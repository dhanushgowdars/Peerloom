"""Requests and swaps, up to the moment when they become sessions."""

import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta

from sqlalchemy import ColumnElement, and_, case, func, or_, select, tuple_, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app import clock
from app.accounts import service as accounts
from app.accounts.models import Membership
from app.errors import Problem, is_conflict_of, not_found
from app.events.service import record
from app.network import service as network
from app.profiles import service as profiles
from app.schemas import encode_cursor
from app.sessions import service as booked
from app.sessions.models import (
    ASK_CHANGES,
    AskStatus,
    LearningSession,
    SessionKind,
    SessionRequest,
    Swap,
)
from app.sessions.service import Connection, People

EXPIRES_AFTER = timedelta(hours=72)
FURTHEST_AHEAD = timedelta(days=90)
MAX_WAITING = 20


@dataclass(frozen=True)
class Wanted:
    """A skill and a time to learn it."""

    skill_id: uuid.UUID
    starts_at: datetime
    minutes: int
    kind: SessionKind = "teach"

    @property
    def ends_at(self) -> datetime:
        return self.starts_at + timedelta(minutes=self.minutes)


def status_now(row: SessionRequest | Swap) -> AskStatus:
    """The true status. Expiry is stored only later, when someone involved looks."""
    if row.status == "pending" and row.expires_at <= clock.now():
        return "expired"
    return row.status


def _change(
    session: Session, row: SessionRequest | Swap, to: AskStatus, actor: Membership | None
) -> None:
    """The only place where a request or swap changes state."""
    name = "swap" if isinstance(row, Swap) else "request"
    if to not in ASK_CHANGES.get(row.status, set()):
        raise Problem(409, f"already_{row.status}", f"This {name} was already {row.status}")
    row.status = to
    record(
        session,
        f"{name}.{to}",
        actor_id=actor.user_id if actor else None,
        subject_id=row.id,
        space_id=row.space_id,
    )


def _check_waiting(row: SessionRequest | Swap) -> None:
    status = status_now(row)
    if status == "expired":
        raise Problem(409, "expired", "This has expired. Send a new one.")
    if status != "pending":
        raise Problem(409, f"already_{status}", f"This was already {status}")


# --- Finding ----------------------------------------------------------------------------


def get_request(session: Session, me: Membership, id_: uuid.UUID) -> SessionRequest:
    r = SessionRequest
    row = session.scalar(
        select(r)
        .where(r.id == id_, r.space_id == me.space_id)
        .where(or_(r.sender_id == me.id, r.recipient_id == me.id))
        .options(joinedload(r.skill))
    )
    if row is None:
        raise not_found()
    return row


def get_swap(session: Session, me: Membership, id_: uuid.UUID) -> Swap:
    row = session.scalar(
        select(Swap)
        .where(Swap.id == id_, Swap.space_id == me.space_id)
        .where(or_(Swap.proposer_id == me.id, Swap.partner_id == me.id))
    )
    if row is None:
        raise not_found()
    return row


def swaps_of(session: Session, requests: list[uuid.UUID]) -> dict[uuid.UUID, Swap]:
    """The swap that each request belongs to, if any."""
    found = {}
    for swap in session.scalars(
        select(Swap).where(
            or_(Swap.first_request_id.in_(requests), Swap.second_request_id.in_(requests))
        )
    ):
        found[swap.first_request_id] = found[swap.second_request_id] = swap
    return found


def list_requests(
    session: Session, me: Membership, box: str, limit: int, cursor: str | None
) -> tuple[list[SessionRequest], str | None]:
    """Requests sent or received, with the newest first."""
    store_expired(session, me)
    r = SessionRequest
    who = {
        "sent": r.sender_id == me.id,
        "received": r.recipient_id == me.id,
        "all": or_(r.sender_id == me.id, r.recipient_id == me.id),
    }[box]
    query = select(r).where(who, r.space_id == me.space_id).options(joinedload(r.skill))
    if cursor:
        query = query.where(tuple_(r.created_at, r.id) < tuple_(*booked.decode_time(cursor)))
    rows = list(session.scalars(query.order_by(r.created_at.desc(), r.id.desc()).limit(limit + 1)))
    last = rows[limit - 1] if len(rows) > limit else None
    return rows[:limit], encode_cursor(last.created_at.isoformat(), last.id) if last else None


def store_expired(session: Session, me: Membership) -> None:
    """Store the expiry of this person's requests. Rows that are busy are left for later."""
    due = clock.now()
    swaps = session.scalars(
        select(Swap)
        .where(Swap.status == "pending", Swap.expires_at <= due)
        .where(or_(Swap.proposer_id == me.id, Swap.partner_id == me.id))
        .order_by(Swap.id)
        .with_for_update(skip_locked=True)
    ).all()
    for swap in swaps:
        _change(session, swap, "expired", None)
        for half in _lock_halves(session, swap):
            _change(session, half, "expired", None)
    r = SessionRequest
    halves = select(Swap.id).where(
        or_(Swap.first_request_id == r.id, Swap.second_request_id == r.id)
    )
    for request in session.scalars(
        select(r)
        .where(r.status == "pending", r.expires_at <= due, ~halves.exists())
        .where(or_(r.sender_id == me.id, r.recipient_id == me.id))
        .order_by(r.id)
        .with_for_update(skip_locked=True)
    ).all():
        _change(session, request, "expired", None)
    session.flush()


def _lock_halves(session: Session, swap: Swap) -> list[SessionRequest]:
    """Both requests of a swap: first what the proposer learns, then what they teach."""
    ids = [swap.first_request_id, swap.second_request_id]
    rows = session.scalars(
        select(SessionRequest)
        .where(SessionRequest.id.in_(ids))
        .order_by(SessionRequest.id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    return sorted(rows, key=lambda row: ids.index(row.id))


# --- Asking -----------------------------------------------------------------------------


def _check_time(wanted: Wanted) -> None:
    now = clock.now()
    if wanted.starts_at <= now:
        raise Problem(422, "invalid_time", "Choose a time in the future")
    if wanted.starts_at > now + FURTHEST_AHEAD:
        raise Problem(422, "invalid_time", "Choose a time in the next 90 days")


def _not_offered() -> Problem:
    return Problem(409, "not_offered", "This skill is not open to requests")


def _blocked(session: Session, a: Membership, b: Membership) -> bool:
    """Whether either blocked the other. Always answer as for something ordinary."""
    return b.user_id in network.hidden_from(session, a.user_id)


def _check_offer(
    session: Session, teacher: Membership, learner: Membership, wanted: Wanted
) -> None:
    profiles.get_skill(session, teacher.space_id, wanted.skill_id)
    offered = profiles.teaches_openly(session, teacher.id, wanted.skill_id)
    if not offered or _blocked(session, teacher, learner):
        raise _not_offered()


def _check_together(session: Session, a: Membership, b: Membership, wanted: Wanted) -> None:
    profiles.get_skill(session, a.space_id, wanted.skill_id)
    # Two people in a pair have agreed to connect already.
    agreed = a.space.kind != "pair"
    both = profiles.both_learn(session, {a.id, b.id}, wanted.skill_id, agreed=agreed)
    if not both or _blocked(session, a, b):
        raise Problem(409, "not_together", "You are not both learning this skill together")


def _check_still_open(session: Session, people: People) -> None:
    """Refuse to go on with something that was asked before one of them blocked the other."""
    # Someone who blocks locks both accounts too, so an answer cannot slip in after the block.
    accounts.lock_users(session, {person.user_id for person in people.values()})
    if _blocked(session, *people.values()):
        raise _not_offered()


def _lock_people(session: Session, me: Membership, other_id: uuid.UUID) -> People:
    people = accounts.lock_members(session, me.space_id, {me.id, other_id})
    if me.id not in people or other_id not in people:
        raise not_found()
    return people


def _check_own_time(session: Session, me: Membership, wanted: Wanted) -> None:
    # The other person's bookings are not checked yet, because that would reveal them.
    if booked.is_booked(session, me.user_id, wanted.starts_at, wanted.ends_at):
        raise Problem(409, "already_booked", "You already have a session at this time")


def _check_room(session: Session, me: Membership, new: int) -> None:
    r = SessionRequest
    if me.space.kind == "pair":
        accounts.lock_users(session, {me.user_id})  # The limit covers their other pairs too.
    waiting = session.scalar(
        select(func.count())
        .select_from(r)
        .where(
            r.sender_id.in_(booked.counted_with(session, me)),
            r.status == "pending",
            r.expires_at > clock.now(),
        )
    )
    if (waiting or 0) + new > MAX_WAITING:
        raise Problem(409, "too_many_requests", "Wait for an answer, or withdraw a request")


def _ask(
    session: Session,
    sender: Membership,
    recipient: Membership,
    teacher: Membership,
    wanted: Wanted,
    message: str | None,
    *,
    expires_at: datetime | None = None,
    previous: SessionRequest | None = None,
) -> SessionRequest:
    row = SessionRequest(
        space_id=sender.space_id,
        sender_id=sender.id,
        recipient_id=recipient.id,
        teacher_id=teacher.id,
        skill_id=wanted.skill_id,
        starts_at=wanted.starts_at,
        ends_at=wanted.ends_at,
        expires_at=expires_at or min(clock.now() + EXPIRES_AFTER, wanted.starts_at),
        message=message,
        kind=wanted.kind,
        status="pending",
        previous_id=previous.id if previous else None,
    )
    session.add(row)
    try:
        session.flush()
    except IntegrityError as error:
        if is_conflict_of(error, "uq_requests_waiting"):
            raise Problem(409, "already_asked", "You are already waiting for an answer") from error
        raise
    record(
        session, "request.sent", actor_id=sender.user_id, subject_id=row.id, space_id=row.space_id
    )
    return row


def send_request(
    session: Session,
    me: Membership,
    to: uuid.UUID,
    wanted: Wanted,
    message: str | None,
) -> SessionRequest:
    """Ask someone to teach, or to learn together. In both, `teacher` is the person asked."""
    if to == me.id:
        raise Problem(422, "not_yourself", "Choose someone else")
    people = _lock_people(session, me, to)
    _check_time(wanted)
    if wanted.kind == "together":
        _check_together(session, people[me.id], people[to], wanted)
    else:
        _check_offer(session, people[to], people[me.id], wanted)
    _check_own_time(session, me, wanted)
    if wanted.kind == "together":
        booked.check_study(session, [people[me.id], people[to]], wanted.starts_at)
    else:
        booked.check_week(session, people[to], wanted.starts_at)
    store_expired(session, me)
    _check_room(session, me, 1)
    return _ask(session, people[me.id], people[to], people[to], wanted, message)


# --- Answering --------------------------------------------------------------------------


def _open_request(
    session: Session, me: Membership, id_: uuid.UUID, *, as_sender: bool = False
) -> tuple[SessionRequest, People]:
    """Lock everyone and everything that an answer needs, then check that it is allowed."""
    row = get_request(session, me, id_)
    people = accounts.lock_members(session, me.space_id, {row.sender_id, row.recipient_id})
    session.refresh(row, ["status", "expires_at"], with_for_update=True)
    if (row.sender_id == me.id) != as_sender:
        who = "sent it" if as_sender else "was asked"
        raise Problem(403, "not_allowed", f"Only the person who {who} can do this")
    if id_ in swaps_of(session, [id_]):
        raise Problem(409, "part_of_swap", "This is half of a swap. Answer the swap instead.")
    _check_waiting(row)
    if len(people) < 2:
        raise not_found()
    return row, people


def accept(session: Session, me: Membership, id_: uuid.UUID) -> LearningSession:
    row, people = _open_request(session, me, id_)
    _check_still_open(session, people)
    _change(session, row, "accepted", me)
    return booked.confirm(session, me, people, [row], None)[0]


def decline(session: Session, me: Membership, id_: uuid.UUID) -> SessionRequest:
    row, _ = _open_request(session, me, id_)
    _change(session, row, "declined", me)
    session.flush()
    return row


def withdraw(session: Session, me: Membership, id_: uuid.UUID) -> SessionRequest:
    row, _ = _open_request(session, me, id_, as_sender=True)
    _change(session, row, "withdrawn", me)
    session.flush()
    return row


def suggest_time(
    session: Session, me: Membership, id_: uuid.UUID, starts_at: datetime, minutes: int,
    message: str | None,
) -> SessionRequest:  # fmt: skip
    """Decline a request and answer with a new one for another time."""
    row, people = _open_request(session, me, id_)
    _check_still_open(session, people)
    wanted = Wanted(row.skill_id, starts_at, minutes, row.kind)
    if (wanted.starts_at, wanted.ends_at) == (row.starts_at, row.ends_at):
        raise Problem(422, "same_time", "Choose a different time, or accept this one")
    _check_time(wanted)
    _check_own_time(session, me, wanted)
    sender, recipient = people[row.recipient_id], people[row.sender_id]
    if row.kind == "together":
        teacher = recipient  # The host is always the person asked.
        booked.check_study(session, [sender, recipient], starts_at)
    else:
        teacher = people[row.teacher_id]
        booked.check_week(session, teacher, starts_at)
    _change(session, row, "declined", me)
    return _ask(session, sender, recipient, teacher, wanted, message, previous=row)


# --- Swaps ------------------------------------------------------------------------------


def propose_swap(
    session: Session,
    me: Membership,
    partner_id: uuid.UUID,
    learn: Wanted,
    teach: Wanted,
    message: str | None,
) -> Swap:
    if partner_id == me.id:
        raise Problem(422, "not_yourself", "Choose someone else")
    if learn.starts_at < teach.ends_at and teach.starts_at < learn.ends_at:
        raise Problem(422, "overlapping_times", "The two sessions overlap")
    people = _lock_people(session, me, partner_id)
    mine, partner = people[me.id], people[partner_id]
    for teacher, learner, wanted in ((partner, mine, learn), (mine, partner, teach)):
        _check_time(wanted)
        _check_offer(session, teacher, learner, wanted)
        _check_own_time(session, me, wanted)
        booked.check_week(session, teacher, wanted.starts_at)
    store_expired(session, me)
    _check_room(session, me, 2)
    now = clock.now()
    expires_at = min(now + EXPIRES_AFTER, learn.starts_at, teach.starts_at)
    first = _ask(session, mine, partner, partner, learn, message, expires_at=expires_at)
    second = _ask(session, mine, partner, mine, teach, None, expires_at=expires_at)
    swap = Swap(
        space_id=me.space_id,
        proposer_id=me.id,
        partner_id=partner_id,
        first_request_id=first.id,
        second_request_id=second.id,
        expires_at=expires_at,
        status="pending",
        proposer_accepted_at=now,
    )
    session.add(swap)
    session.flush()
    record(session, "swap.proposed", actor_id=me.user_id, subject_id=swap.id, space_id=me.space_id)
    return swap


def _open_swap(
    session: Session, me: Membership, id_: uuid.UUID, *, as_proposer: bool = False
) -> tuple[Swap, list[SessionRequest], People]:
    swap = get_swap(session, me, id_)
    people = accounts.lock_members(session, me.space_id, {swap.proposer_id, swap.partner_id})
    session.refresh(swap, ["status", "expires_at"], with_for_update=True)
    if (swap.proposer_id == me.id) != as_proposer:
        who = "proposed it" if as_proposer else "was asked"
        raise Problem(403, "not_allowed", f"Only the person who {who} can do this")
    _check_waiting(swap)
    if len(people) < 2:
        raise not_found()
    return swap, _lock_halves(session, swap), people


def accept_swap(session: Session, me: Membership, id_: uuid.UUID) -> list[LearningSession]:
    """Confirm both sessions, or neither. Everything is in the caller's one transaction."""
    swap, halves, people = _open_swap(session, me, id_)
    _check_still_open(session, people)
    swap.partner_accepted_at = clock.now()
    _change(session, swap, "accepted", me)
    for half in halves:
        _change(session, half, "accepted", me)
    session.flush()
    return booked.confirm(session, me, people, halves, swap)


def close_swap(session: Session, me: Membership, id_: uuid.UUID, to: AskStatus) -> Swap:
    """Decline a swap, or withdraw it."""
    swap, halves, _ = _open_swap(session, me, id_, as_proposer=to == "withdrawn")
    _change(session, swap, to, me)
    for half in halves:
        _change(session, half, to, me)
    session.flush()
    return swap


# --- Leaving, and summaries -------------------------------------------------------------


def _waiting_with(member_id: uuid.UUID) -> tuple[ColumnElement[bool], ColumnElement[bool]]:
    now = clock.now()
    r = SessionRequest
    return (
        and_(
            Swap.status == "pending",
            Swap.expires_at > now,
            or_(Swap.proposer_id == member_id, Swap.partner_id == member_id),
        ),
        and_(
            r.status == "pending",
            r.expires_at > now,
            or_(r.sender_id == member_id, r.recipient_id == member_id),
        ),
    )


def count_waiting(session: Session, member_id: uuid.UUID) -> int:
    """Requests that leaving would close. A swap counts as two."""
    _, requests = _waiting_with(member_id)
    query = select(func.count()).select_from(SessionRequest).where(requests)
    return session.scalar(query) or 0


def close_all(session: Session, actor: Membership, leaver: Membership) -> int:
    """Close everything still waiting, and delete the messages that the leaver wrote."""
    store_expired(session, leaver)
    swaps, requests = _waiting_with(leaver.id)
    query = select(Swap).where(swaps).order_by(Swap.id)
    for swap in session.scalars(query.with_for_update()).all():
        _change(session, swap, _closed_by(leaver, swap.proposer_id), actor)
    session.flush()
    r = SessionRequest
    rows = session.scalars(select(r).where(requests).order_by(r.id).with_for_update()).all()
    for row in rows:
        _change(session, row, _closed_by(leaver, row.sender_id), actor)
    session.flush()
    session.execute(update(r).where(r.sender_id == leaver.id).values(message=None))
    return len(rows)


def _closed_by(leaver: Membership, sender_id: uuid.UUID) -> AskStatus:
    return "withdrawn" if leaver.id == sender_id else "declined"


def count_to_answer(session: Session, me: Membership) -> int:
    """Requests and swaps that wait for this person's answer. A swap counts once."""
    now = clock.now()
    r = SessionRequest
    halves = select(Swap.id).where(
        or_(Swap.first_request_id == r.id, Swap.second_request_id == r.id)
    )
    requests = select(func.count()).select_from(r)
    requests = requests.where(r.recipient_id == me.id, r.status == "pending", r.expires_at > now)
    swaps = select(func.count()).select_from(Swap)
    swaps = swaps.where(Swap.partner_id == me.id, Swap.status == "pending", Swap.expires_at > now)
    return (session.scalar(requests.where(~halves.exists())) or 0) + (session.scalar(swaps) or 0)


def request_connections(session: Session, me: Membership) -> set[Connection]:
    _, waiting = _waiting_with(me.id)
    query = select(SessionRequest).where(waiting)
    return {
        Connection(
            row.recipient_id if row.sender_id == me.id else row.sender_id,
            row.skill_id,
            "requested",
            row.teacher_id == me.id and row.kind == "teach",
            row.kind,
        )
        for row in session.scalars(query)
    }


def count_unanswered(session: Session, space_id: uuid.UUID) -> list[tuple[uuid.UUID, int, int]]:
    """For each skill, requests still waiting, and those that expired in the last 30 days."""
    r = SessionRequest
    now = clock.now()
    waiting = and_(r.status == "pending", r.expires_at > now)
    expired = and_(
        or_(r.status == "expired", and_(r.status == "pending", r.expires_at <= now)),
        r.expires_at > now - timedelta(days=30),
    )
    rows = session.execute(
        select(r.skill_id, func.count(case((waiting, 1))), func.count(case((expired, 1))))
        .where(r.space_id == space_id, or_(waiting, expired))
        .group_by(r.skill_id)
    )
    return [(skill, a, b) for skill, a, b in rows]
