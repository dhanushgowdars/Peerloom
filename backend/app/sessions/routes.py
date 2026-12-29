import uuid
from collections.abc import Iterable
from dataclasses import asdict, replace
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session

from app import clock
from app.accounts import service as accounts
from app.accounts.models import Membership
from app.db import Db
from app.deps import require
from app.errors import Problem
from app.idempotency import IdempotencyKey, once
from app.permissions import Action
from app.retry import RetryingRoute
from app.schemas import Cursor, Limit, Page, PersonRef, SkillRef
from app.sessions import asking, service
from app.sessions import schemas as s
from app.sessions.asking import Wanted
from app.sessions.models import LearningSession, SessionRequest, Swap

router = APIRouter(prefix="/spaces/{space_id}", tags=["sessions"], route_class=RetryingRoute)

Asker = Annotated[Membership, Depends(require(Action.ASK))]
Party = Annotated[Membership, Depends(require(Action.ANSWER))]
Reader = Annotated[Membership, Depends(require(Action.READ_PRIVATE))]


# --- Building answers -------------------------------------------------------------------


def _person(member: Membership) -> PersonRef:
    return PersonRef(
        id=member.id, display_name=member.user.display_name, portrait=member.user.portrait
    )


def _named(id_: uuid.UUID, names: dict[uuid.UUID, tuple[str, str | None]]) -> PersonRef:
    name, portrait = names[id_]
    return PersonRef(id=id_, display_name=name, portrait=portrait)


def _requests(db: Session, rows: list[SessionRequest]) -> list[s.RequestOut]:
    names = accounts.names_of(db, {id_ for r in rows for id_ in (r.sender_id, r.recipient_id)})
    swaps = asking.swaps_of(db, [row.id for row in rows])
    return [
        s.RequestOut(
            id=r.id,
            sender=_named(r.sender_id, names),
            recipient=_named(r.recipient_id, names),
            teacher_id=r.teacher_id,
            skill=SkillRef.model_validate(r.skill),
            starts_at=r.starts_at,
            ends_at=r.ends_at,
            expires_at=r.expires_at,
            message=r.message,
            kind=r.kind,
            status=asking.status_now(r),
            previous_id=r.previous_id,
            swap_id=swaps[r.id].id if r.id in swaps else None,
            created_at=r.created_at,
        )
        for r in rows
    ]


def _request(db: Session, me: Membership, row: SessionRequest) -> s.RequestOut:
    return _requests(db, [asking.get_request(db, me, row.id)])[0]


def _swap(db: Session, me: Membership, swap: Swap) -> s.SwapOut:
    halves = [
        asking.get_request(db, me, id_) for id_ in (swap.first_request_id, swap.second_request_id)
    ]
    learn, teach = _requests(db, halves)
    return s.SwapOut(
        id=swap.id,
        status=asking.status_now(swap),
        expires_at=swap.expires_at,
        learn=learn,
        teach=teach,
    )


def _sessions(db: Session, me: Membership, rows: list[LearningSession]) -> list[s.SessionOut]:
    others = service.other_halves(db, rows)
    answers = service.reflections_of(db, [row.id for row in rows])
    items = []
    for row in rows:
        other = others.get(row.id)
        # Someone who only took a spare seat is not told about the swap.
        if other and me.id not in {row.teacher_id, other.teacher_id}:
            other = None
        given = answers[row.id]
        mine = next((r for r in given if r.author_id == me.id), None)
        items.append(
            s.SessionOut(
                id=row.id,
                skill=SkillRef.model_validate(row.skill),
                teacher=_person(row.teacher),
                learners=[
                    _person(seat.learner)
                    for seat in row.seats
                    if seat.status == ("released" if row.status == "cancelled" else "active")
                ],
                i_teach=row.teacher_id == me.id and row.kind == "teach",
                starts_at=row.starts_at,
                ends_at=row.ends_at,
                seat_count=row.seat_count,
                kind=row.kind,
                status=service.status_now(row),
                version=row.version,
                agenda=row.agenda,
                notes=row.notes,
                meeting_link=row.meeting_link,
                other_half=s.SwapHalf(
                    session_id=other.id,
                    status=service.status_now(other),
                    decision_needed=other.status == "cancelled"
                    and row.teacher_id == me.id
                    and row.status == "confirmed"
                    and row.kept_at is None
                    and row.starts_at > clock.now(),
                )
                if other
                else None,
                answers=[s.Answer(person_id=r.author_id, happened=r.happened) for r in given],
                answers_conflict=len({r.happened for r in given}) == 2,
                my_reflection=s.MyReflection.model_validate(mine) if mine else None,
                answer_by=service.answer_by(row),
            )
        )
    return items


def _session(db: Session, me: Membership, row: LearningSession) -> s.SessionOut:
    return _sessions(db, me, [service.get_session(db, me, row.id)])[0]


def _refuse_stale(db: Session, me: Membership, error: service.Stale) -> Problem:
    current = _session(db, me, error.row).model_dump(mode="json")
    return Problem(error.status, error.code, error.title, current=current)


def _effects(
    db: Session, me: Membership, row: LearningSession, effects: service.Effects
) -> s.CancelOut:
    other = service.other_halves(db, [row]).get(row.id)
    in_swap = other is not None and me.id in {row.teacher_id, other.teacher_id}
    return s.CancelOut(
        session_id=row.id,
        version=row.version,
        session_ends=effects.ends_session,
        affected=[_person(member) for member in effects.affected],
        other_half_continues=in_swap and other is not None and other.status == "confirmed",
    )


def _wanted(body: s.WantedIn) -> Wanted:
    return Wanted(body.skill_id, body.starts_at, body.minutes)


# --- Requests ---------------------------------------------------------------------------


@router.get("/requests")
def list_requests(
    me: Reader,
    db: Db,
    box: Literal["all", "sent", "received"] = "all",
    limit: Limit = 50,
    cursor: Cursor = None,
) -> Page[s.RequestOut]:
    """Your own requests, sent and received, with the newest first."""
    rows, after = asking.list_requests(db, me, box, limit, cursor)
    return Page(items=_requests(db, rows), next_cursor=after)


@router.post("/requests", status_code=201)
def send_request(
    body: s.RequestIn, me: Asker, db: Db, request: Request, idempotency_key: IdempotencyKey
) -> s.RequestOut:
    """Ask someone to teach you, or to learn with you, at a time.

    It expires after 72 hours, or when that time comes.
    """

    def work() -> s.RequestOut:
        wanted = replace(_wanted(body), kind=body.kind)
        row = asking.send_request(db, me, body.to, wanted, body.message)
        return _request(db, me, row)

    return once(db, request, me, idempotency_key, body, work)


@router.post("/requests/{request_id}/accept", status_code=201)
def accept_request(
    request_id: uuid.UUID, me: Party, db: Db, request: Request, idempotency_key: IdempotencyKey
) -> s.SessionOut:
    """Agree, which books both people."""

    def work() -> s.SessionOut:
        return _session(db, me, asking.accept(db, me, request_id))

    return once(db, request, me, idempotency_key, None, work)


@router.post("/requests/{request_id}/decline")
def decline_request(request_id: uuid.UUID, me: Party, db: Db) -> s.RequestOut:
    return _request(db, me, asking.decline(db, me, request_id))


@router.post("/requests/{request_id}/withdraw")
def withdraw_request(request_id: uuid.UUID, me: Party, db: Db) -> s.RequestOut:
    return _request(db, me, asking.withdraw(db, me, request_id))


@router.post("/requests/{request_id}/counter", status_code=201)
def suggest_another_time(
    request_id: uuid.UUID,
    body: s.AnotherTimeIn,
    me: Party,
    db: Db,
    request: Request,
    idempotency_key: IdempotencyKey,
) -> s.RequestOut:
    """Close a request and answer with a linked one for another time."""

    def work() -> s.RequestOut:
        new = asking.suggest_time(db, me, request_id, body.starts_at, body.minutes, body.message)
        return _request(db, me, new)

    return once(db, request, me, idempotency_key, body, work)


# --- Swaps ------------------------------------------------------------------------------


@router.post("/swaps", status_code=201)
def propose_swap(
    body: s.SwapIn, me: Asker, db: Db, request: Request, idempotency_key: IdempotencyKey
) -> s.SwapOut:
    """Propose two sessions, one in each direction. Both are booked together, or neither."""

    def work() -> s.SwapOut:
        learn, teach = _wanted(body.learn), _wanted(body.teach)
        return _swap(db, me, asking.propose_swap(db, me, body.to, learn, teach, body.message))

    return once(db, request, me, idempotency_key, body, work)


@router.post("/swaps/{swap_id}/accept", status_code=201)
def accept_swap(
    swap_id: uuid.UUID, me: Party, db: Db, request: Request, idempotency_key: IdempotencyKey
) -> s.SwapConfirmed:
    def work() -> s.SwapConfirmed:
        made = asking.accept_swap(db, me, swap_id)
        return s.SwapConfirmed(sessions=[_session(db, me, row) for row in made])

    return once(db, request, me, idempotency_key, None, work)


@router.post("/swaps/{swap_id}/decline")
def decline_swap(swap_id: uuid.UUID, me: Party, db: Db) -> s.SwapOut:
    return _swap(db, me, asking.close_swap(db, me, swap_id, "declined"))


@router.post("/swaps/{swap_id}/withdraw")
def withdraw_swap(swap_id: uuid.UUID, me: Party, db: Db) -> s.SwapOut:
    return _swap(db, me, asking.close_swap(db, me, swap_id, "withdrawn"))


# --- Sessions ---------------------------------------------------------------------------


@router.get("/waiting")
def get_waiting(me: Reader, db: Db) -> s.WaitingOut:
    """How many things are waiting for you, for a badge or a reminder on the page."""
    waiting = service.count_waiting(db, me)
    return s.WaitingOut(to_answer=asking.count_to_answer(db, me), **asdict(waiting))


@router.get("/sessions")
def list_sessions(
    me: Reader,
    db: Db,
    when: Literal["upcoming", "past"] = "upcoming",
    limit: Limit = 50,
    cursor: Cursor = None,
) -> Page[s.SessionOut]:
    """Sessions you teach or have a seat in. Past ones include any that were cancelled."""
    rows, after = service.list_sessions(db, me, when, limit, cursor)
    return Page(items=_sessions(db, me, rows), next_cursor=after)


@router.get("/sessions/open")
def list_open_sessions(
    me: Asker, db: Db, skill_id: uuid.UUID | None = None, limit: Limit = 50
) -> s.OpenSessionsOut:
    """Coming sessions with a free seat. Who has joined is not shown."""
    items: Iterable[LearningSession] = service.list_open(db, me, skill_id, limit)
    return s.OpenSessionsOut(
        items=[
            s.OpenSessionOut(
                id=row.id,
                skill=SkillRef.model_validate(row.skill),
                teacher=_person(row.teacher),
                starts_at=row.starts_at,
                ends_at=row.ends_at,
                seat_count=row.seat_count,
                kind=row.kind,
                seats_free=row.seat_count - len(service.active_learners(row)),
            )
            for row in items
        ]
    )


@router.get("/sessions/{session_id}")
def get_session(session_id: uuid.UUID, me: Reader, db: Db) -> s.SessionOut:
    return _sessions(db, me, [service.get_session(db, me, session_id)])[0]


@router.patch("/sessions/{session_id}")
def edit_session(session_id: uuid.UUID, body: s.SessionPatch, me: Party, db: Db) -> s.SessionOut:
    """Change the agenda or notes. The teacher can also change the link and number of seats."""
    changes = body.model_dump(exclude_unset=True, exclude={"version"})
    try:
        return _session(db, me, service.edit(db, me, session_id, body.version, changes))
    except service.Stale as error:
        raise _refuse_stale(db, me, error) from error


@router.post("/sessions/{session_id}/seats", status_code=201)
def join_session(
    session_id: uuid.UUID, me: Asker, db: Db, request: Request, idempotency_key: IdempotencyKey
) -> s.SessionOut:
    """Take a free seat."""

    def work() -> s.SessionOut:
        return _session(db, me, service.join(db, me, session_id))

    return once(db, request, me, idempotency_key, None, work)


@router.get("/sessions/{session_id}/cancellation-preview")
def preview_cancellation(session_id: uuid.UUID, me: Party, db: Db) -> s.CancelOut:
    """Who would be affected. Send its version when you cancel."""
    row, effects = service.preview_cancel(db, me, session_id)
    return _effects(db, me, row, effects)


@router.post("/sessions/{session_id}/cancel")
def cancel_session(
    session_id: uuid.UUID,
    body: s.CancelIn,
    me: Party,
    db: Db,
    request: Request,
    idempotency_key: IdempotencyKey,
) -> s.CancelOut:
    """Cancel a session you teach, or give up your seat. An interface must ask first.

    It is refused if anything has changed since the preview, so nobody is affected unseen.
    """

    def work() -> s.CancelOut:
        try:
            row, effects = service.cancel(db, me, session_id, body.version)
        except service.Stale as error:
            raise _refuse_stale(db, me, error) from error
        return _effects(db, me, row, effects)

    return once(db, request, me, idempotency_key, body, work)


@router.post("/sessions/{session_id}/keep")
def keep_session(session_id: uuid.UUID, me: Party, db: Db) -> s.SessionOut:
    """After the other half of a swap is cancelled, say that you will still teach this one."""
    return _session(db, me, service.keep(db, me, session_id))


@router.post("/sessions/{session_id}/reflections")
def reflect(session_id: uuid.UUID, body: s.ReflectionIn, me: Party, db: Db) -> s.SessionOut:
    """Say whether a session took place, and what changed. Sending it again replaces it."""
    row = service.reflect(db, me, session_id, **body.model_dump())
    return _session(db, me, row)
