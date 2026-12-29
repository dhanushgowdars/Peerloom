"""Booked sessions: seats, changes, cancellation and completion.

Rows are always locked in this order: memberships, swaps, requests, sessions, users. Each kind
is locked by ascending identifier.
"""

import re
import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Any

from sqlalchemy import Select, and_, func, or_, select, tuple_, update
from sqlalchemy.dialects.postgresql import Range
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload, selectinload

from app import clock
from app.accounts import service as accounts
from app.accounts.models import Membership
from app.errors import Problem, is_conflict_of, not_found
from app.events.service import record
from app.network import service as network
from app.profiles import service as profiles
from app.schemas import decode_cursor, encode_cursor
from app.sessions.models import (
    SESSION_CHANGES,
    Booking,
    LearningSession,
    Reflection,
    Seat,
    SessionKind,
    SessionRequest,
    SessionStatus,
    Swap,
)
from engine.together import MOST_STUDY_SESSIONS

People = dict[uuid.UUID, Membership]
TIME_TO_ANSWER = timedelta(days=14)
WEEK = timedelta(days=7)
# In a private pair, a link leads only to these. A pattern is used rather than a parser, because
# browsers and parsers can disagree about where an address leads.
MEETING_LINK = re.compile(
    r"https://(meet\.jit\.si|meet\.google\.com|([a-z0-9-]+\.)+zoom\.us"
    r"|teams\.microsoft\.com|teams\.live\.com)/[^\\]*",
    re.IGNORECASE,
)


def _note(session: Session, row: LearningSession, type_: str, actor: Membership | None) -> None:
    record(
        session,
        type_,
        actor_id=actor.user_id if actor else None,
        subject_id=row.id,
        space_id=row.space_id,
    )


def _finish(
    session: Session, row: LearningSession, to: SessionStatus, actor: Membership | None
) -> None:
    """The only place where a session changes state."""
    if to not in SESSION_CHANGES.get(row.status, set()):
        raise _final(row)
    row.status = to
    row.version += 1
    _note(session, row, f"session.{to}", actor)


def _final(row: LearningSession) -> Problem:
    status = status_now(row)
    words = {
        "not_held": "did not take place",
        "completed": "is complete",
        "unconfirmed": "was never confirmed, and it is too late to say what happened",
    }
    return Problem(409, f"already_{status}", f"This session {words.get(status, f'is {status}')}")


def answer_by(row: LearningSession) -> datetime:
    """When it becomes too late to say whether a session took place."""
    return row.ends_at + TIME_TO_ANSWER


def status_now(row: LearningSession) -> SessionStatus:
    """The true status. A session nobody settled is stored as such only when someone looks."""
    if row.status == "confirmed" and answer_by(row) <= clock.now():
        return "unconfirmed"
    return row.status


def store_unconfirmed(session: Session, me: Membership) -> None:
    """Store the end of this person's sessions that nobody settled. Busy rows are left."""
    s = LearningSession
    due = select(s.id).where(
        _mine(me), s.status == "confirmed", s.ends_at <= clock.now() - TIME_TO_ANSWER
    )
    rows = session.scalars(
        select(s)
        .where(s.id.in_(due), s.status == "confirmed")
        .order_by(s.id)
        .with_for_update(skip_locked=True)
        .execution_options(populate_existing=True)
    ).all()
    for row in rows:
        _finish(session, row, "unconfirmed", None)
    session.flush()


# --- Finding ----------------------------------------------------------------------------


def _full() -> Select[LearningSession]:
    # The person asking can be among these people, so load everything that the caller relies on.
    teacher, learner = joinedload(LearningSession.teacher), joinedload(Seat.learner)
    return select(LearningSession).options(
        joinedload(LearningSession.skill),
        teacher.joinedload(Membership.user),
        teacher.joinedload(Membership.space),
        selectinload(LearningSession.seats).options(
            learner.joinedload(Membership.user), learner.joinedload(Membership.space)
        ),
    )


def _mine(me: Membership) -> Any:
    """Sessions that someone teaches, or has a seat in. Giving up a seat ends access."""
    seat = select(Seat.session_id).where(
        Seat.learner_id == me.id, Seat.status.in_(["active", "released"])
    )
    return and_(
        LearningSession.space_id == me.space_id,
        or_(LearningSession.teacher_id == me.id, LearningSession.id.in_(seat)),
    )


def active_learners(row: LearningSession) -> list[uuid.UUID]:
    return [seat.learner_id for seat in row.seats if seat.status == "active"]


def get_session(
    session: Session, me: Membership, id_: uuid.UUID, *, lock: bool = False
) -> LearningSession:
    """A session that this person takes part in. Any other looks as if it did not exist."""
    if lock:
        session.execute(
            select(LearningSession.id).where(LearningSession.id == id_).with_for_update()
        )
    query = _full().where(LearningSession.id == id_, _mine(me))
    row = session.scalar(query.execution_options(populate_existing=True))
    if row is None:
        raise not_found()
    return row


def list_sessions(
    session: Session, me: Membership, when: str, limit: int, cursor: str | None
) -> tuple[list[LearningSession], str | None]:
    """Upcoming sessions with the soonest first, or past and cancelled with the latest first."""
    store_unconfirmed(session, me)
    s = LearningSession
    upcoming = and_(s.status == "confirmed", s.ends_at > clock.now())
    query = _full().where(_mine(me), upcoming if when == "upcoming" else ~upcoming)
    place = tuple_(s.starts_at, s.id)
    if cursor:
        moment, id_ = decode_time(cursor)
        query = query.where(
            place > tuple_(moment, id_) if when == "upcoming" else place < tuple_(moment, id_)
        )
    order = [s.starts_at, s.id] if when == "upcoming" else [s.starts_at.desc(), s.id.desc()]
    rows = list(session.scalars(query.order_by(*order).limit(limit + 1)))
    last = rows[limit - 1] if len(rows) > limit else None
    return rows[:limit], encode_cursor(last.starts_at.isoformat(), last.id) if last else None


def decode_time(cursor: str) -> tuple[datetime, uuid.UUID]:
    text, id_ = decode_cursor(cursor)
    try:
        moment = datetime.fromisoformat(text)
    except ValueError as error:
        raise Problem(422, "invalid_cursor", "This cursor is not valid") from error
    if moment.tzinfo is None:
        raise Problem(422, "invalid_cursor", "This cursor is not valid")
    return moment, id_


def list_open(
    session: Session, me: Membership, skill_id: uuid.UUID | None = None, limit: int = 100
) -> list[LearningSession]:
    """Coming sessions with a free seat, other than this person's own."""
    s = LearningSession
    taken = (
        select(func.count())
        .select_from(Seat)
        .where(Seat.session_id == s.id, Seat.status == "active")
        .scalar_subquery()
    )
    query = (
        _full()
        .where(s.space_id == me.space_id, s.status == "confirmed", s.starts_at > clock.now())
        .where(s.seat_count > taken, ~_mine(me))
        .order_by(s.starts_at, s.id)
        .limit(limit)
    )
    if hidden := network.hidden_from(session, me.user_id):
        # Neither the teacher nor anyone who has a seat may be someone they blocked.
        apart = select(Membership.id).where(
            Membership.space_id == me.space_id, Membership.user_id.in_(hidden)
        )
        joined = select(Seat.session_id).where(Seat.learner_id.in_(apart), Seat.status == "active")
        query = query.where(s.teacher_id.not_in(apart), s.id.not_in(joined))
    if skill_id:
        query = query.where(s.skill_id == skill_id)
    return list(session.scalars(query))


def other_halves(session: Session, rows: list[LearningSession]) -> dict[uuid.UUID, LearningSession]:
    """For each session in a swap, the other one."""
    swaps = {row.swap_id for row in rows if row.swap_id}
    if not swaps:
        return {}
    both = list(session.scalars(select(LearningSession).where(LearningSession.swap_id.in_(swaps))))
    return {
        row.id: other
        for row in rows
        for other in both
        if row.swap_id and other.swap_id == row.swap_id and other.id != row.id
    }


def reflections_of(session: Session, ids: list[uuid.UUID]) -> dict[uuid.UUID, list[Reflection]]:
    found: dict[uuid.UUID, list[Reflection]] = {id_: [] for id_ in ids}
    query = select(Reflection).where(Reflection.session_id.in_(ids))
    for row in session.scalars(query.order_by(Reflection.created_at, Reflection.id)):
        found[row.session_id].append(row)
    return found


# --- Booking ----------------------------------------------------------------------------


def counted_with(session: Session, me: Membership) -> list[uuid.UUID]:
    """The memberships that share one person's limits.

    Each community has its own. All of a person's private pairs count together, because each
    is only a small part of what they agreed to.
    """
    if me.space.kind != "pair":
        return [me.id]
    query = select(Membership.id).where(
        Membership.user_id == me.user_id, Membership.space.has(kind="pair")
    )
    return list(session.scalars(query))


def _agreed(
    session: Session, me: Membership, kind: SessionKind, start: datetime, end: datetime
) -> dict[uuid.UUID, list[datetime]]:
    """When each member's sessions of one kind begin. Only teaching is a load on one person."""
    s = LearningSession
    chosen = [
        s.kind == kind,
        s.status.in_(["confirmed", "completed"]),
        s.starts_at >= start,
        s.starts_at < end,
    ]
    here: dict[uuid.UUID, uuid.UUID] = {}
    if me.space.kind == "pair":
        people = session.scalars(
            select(Membership)
            .where(Membership.space_id == me.space_id)
            .options(joinedload(Membership.space))
        )
        here = {other: person.id for person in people for other in counted_with(session, person)}
    else:
        chosen.append(s.space_id == me.space_id)

    def of(column: Any) -> Any:
        return and_(*chosen, column.in_(list(here))) if here else and_(*chosen)

    query = select(s.teacher_id, s.starts_at).where(of(s.teacher_id))
    rows = list(session.execute(query))
    if kind == "together":
        seats = select(Seat.learner_id, s.starts_at).join(s, s.id == Seat.session_id)
        rows += session.execute(seats.where(Seat.status == "active", of(Seat.learner_id)))
    found: dict[uuid.UUID, list[datetime]] = {}
    for person, starts_at in rows:
        found.setdefault(here.get(person, person), []).append(starts_at)
    return found


def teaching_counts(
    session: Session, me: Membership, start: datetime, end: datetime
) -> dict[uuid.UUID, int]:
    """How many sessions each member of a space has agreed to teach between two moments."""
    return {id_: len(at) for id_, at in _agreed(session, me, "teach", start, end).items()}


def study_counts(
    session: Session, me: Membership, start: datetime, end: datetime
) -> dict[uuid.UUID, int]:
    """The same for learning together, for both people in each session."""
    return {id_: len(at) for id_, at in _agreed(session, me, "together", start, end).items()}


def check_week(session: Session, teacher: Membership, starts_at: datetime) -> None:
    """Refuse a session above the teacher's limit for that week. Exact only while locked."""
    week = clock.week_of(starts_at, teacher.space.time_zone)
    count = teaching_counts(session, teacher, *week).get(teacher.id, 0)
    if count >= teacher.weekly_limit:
        raise Problem(409, "week_full", "This would pass the weekly teaching limit")


def has_room_to_study(taken: list[datetime], starts_at: datetime) -> bool:
    """Whether every seven days that contain this session would hold at most three of them.

    `taken` has only coming sessions, so nobody ever has more than three ahead in a week.
    """
    near = sorted([*(at for at in taken if abs(at - starts_at) < WEEK), starts_at])
    ends = zip(near, near[MOST_STUDY_SESSIONS:], strict=False)
    return all(last - first >= WEEK for first, last in ends)


def coming_study(
    session: Session, me: Membership, start: datetime, end: datetime
) -> dict[uuid.UUID, list[datetime]]:
    """When members have agreed to learn together, near these times and not in the past."""
    return _agreed(session, me, "together", max(clock.now(), start - WEEK), end + WEEK)


def check_study(session: Session, people: list[Membership], starts_at: datetime) -> None:
    """Refuse a fourth session of learning together in seven days. Exact only while locked."""
    taken = coming_study(session, people[0], starts_at, starts_at)
    if not all(has_room_to_study(taken.get(person.id, []), starts_at) for person in people):
        raise Problem(409, "week_full", "One of you already has three study sessions in that week")


def is_booked(session: Session, user_id: uuid.UUID, starts_at: datetime, ends_at: datetime) -> bool:
    """Whether someone already has a session then, in any space."""
    query = select(Booking.id).where(
        Booking.user_id == user_id,
        Booking.status == "active",
        Booking.during.overlaps(Range(starts_at, ends_at)),
    )
    return session.scalar(query.limit(1)) is not None


def busy_times(
    session: Session, space_id: uuid.UUID, start: datetime, end: datetime
) -> dict[uuid.UUID, list[tuple[datetime, datetime]]]:
    """When each member of a space is booked, in any space. Never shown to anyone directly."""
    # Two queries, because PostgreSQL chose a slow plan for a join before it had any statistics.
    members = {
        user: member
        for member, user in session.execute(
            select(Membership.id, Membership.user_id).where(
                Membership.space_id == space_id, Membership.status == "active"
            )
        )
    }
    rows = session.execute(
        select(Booking.user_id, Booking.during)
        .where(Booking.user_id.in_(list(members)), Booking.status == "active")
        .where(Booking.during.overlaps(Range(start, end)))
    )
    found: dict[uuid.UUID, list[tuple[datetime, datetime]]] = {}
    for user, during in rows:
        if during.lower and during.upper:  # Always true. It satisfies the type checker.
            found.setdefault(members[user], []).append((during.lower, during.upper))
    return found


def _book(
    session: Session, me: Membership, wanted: list[tuple[Membership, LearningSession]]
) -> None:
    """Give people's time to sessions. Nobody can have two at once, in any space."""
    accounts.lock_users(session, {person.user_id for person, _ in wanted})
    for person, row in sorted(wanted, key=lambda w: (w[0].user_id, w[1].starts_at)):
        mine = person.id == me.id  # Read now, because nothing can be read after a failed insert.
        if is_booked(session, person.user_id, row.starts_at, row.ends_at):
            # Which space it is in, or what it is, is never said.
            raise _busy(mine)
        session.add(
            Booking(
                user_id=person.user_id,
                session_id=row.id,
                during=Range(row.starts_at, row.ends_at),
                status="active",
            )
        )
        try:
            session.flush()
        except IntegrityError as error:
            # The lock should make this impossible. The database has the last word.
            if is_conflict_of(error, "ex_bookings_no_overlap"):
                raise _busy(mine) from error
            raise


def _busy(myself: bool) -> Problem:
    if myself:
        return Problem(409, "already_booked", "You already have a session at this time")
    return Problem(409, "not_available", "The other person is not available at this time")


def confirm(
    session: Session, me: Membership, people: People, asked: list[SessionRequest], swap: Swap | None
) -> list[LearningSession]:
    """Turn accepted requests into sessions. The caller has locked the people and requests."""
    made: list[LearningSession] = []
    wanted = []
    if me.space.kind == "pair":
        # Limits here cover other pairs, so two answers in different pairs must take turns.
        accounts.lock_users(session, {person.user_id for person in people.values()})
    for request in asked:
        teacher, learner = people[request.teacher_id], people[request.learner_id]
        if request.kind == "together":
            check_study(session, [teacher, learner], request.starts_at)
        else:
            check_week(session, teacher, request.starts_at)
        row = LearningSession(
            space_id=request.space_id,
            teacher_id=teacher.id,
            skill_id=request.skill_id,
            request_id=request.id,
            swap_id=swap.id if swap else None,
            kind=request.kind,
            starts_at=request.starts_at,
            ends_at=request.ends_at,
        )
        session.add(row)
        session.flush()
        session.add(Seat(session_id=row.id, learner_id=learner.id, status="active"))
        _note(session, row, "session.confirmed", me)
        made.append(row)
        wanted += [(teacher, row), (learner, row)]
    _book(session, me, wanted)
    return made


def join(session: Session, me: Membership, id_: uuid.UUID) -> LearningSession:
    people = accounts.lock_members(session, me.space_id, {me.id})
    row = session.scalar(
        select(LearningSession)
        .where(LearningSession.id == id_, LearningSession.space_id == me.space_id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    if row is None or me.id not in people:
        raise not_found()
    if row.teacher_id == me.id:
        raise Problem(409, "own_session", "You are teaching this session")
    _still_coming(row)
    taken = set(
        session.scalars(
            select(Seat.learner_id).where(Seat.session_id == id_, Seat.status == "active")
        )
    )
    if me.id in taken:
        raise Problem(409, "already_joined", "You already have a seat in this session")
    _refuse_blocked(session, me, {row.teacher_id, *taken})
    if len(taken) >= row.seat_count:
        raise Problem(409, "session_full", "The last seat has been taken")
    session.add(Seat(session_id=row.id, learner_id=me.id, status="active"))
    _book(session, me, [(people[me.id], row)])
    row.version += 1
    _note(session, row, "seat.joined", me)
    session.flush()
    return row


def _refuse_blocked(session: Session, me: Membership, others: set[uuid.UUID]) -> None:
    """Someone who blocked this person, or was blocked, has no session that they can find."""
    users = set(session.scalars(select(Membership.user_id).where(Membership.id.in_(others))))
    # Someone who blocks locks both accounts too, so a seat cannot be taken after the block.
    accounts.lock_users(session, {me.user_id, *users})
    if users & network.hidden_from(session, me.user_id):
        raise not_found()


def _still_coming(row: LearningSession) -> None:
    if row.status != "confirmed":
        raise _final(row)
    if row.starts_at <= clock.now():
        raise Problem(409, "already_started", "This session has already started")


# --- Changing ---------------------------------------------------------------------------


class Stale(Problem):
    """Someone else changed the session first. The answer includes its current state."""

    def __init__(self, row: LearningSession) -> None:
        super().__init__(409, "out_of_date", "This session has changed. Look at it again.")
        self.row = row


def edit(
    session: Session, me: Membership, id_: uuid.UUID, version: int, changes: dict[str, Any]
) -> LearningSession:
    row = get_session(session, me, id_, lock=True)
    if row.version != version:
        raise Stale(row)
    if status_now(row) not in {"confirmed", "completed"}:
        raise _final(row)
    if row.teacher_id != me.id and changes.keys() & {"seat_count", "meeting_link"}:
        who = "teacher" if row.kind == "teach" else "person who was asked"
        raise Problem(403, "not_allowed", f"Only the {who} can change the seats or the link")
    if row.kind == "together" and changes.get("seat_count", 1) != 1:
        raise Problem(403, "not_allowed", "Learning together is for two people")
    if me.space.kind == "pair" and not _may_link(changes.get("meeting_link")):
        raise Problem(
            422, "link_not_allowed", "Use a link from Jitsi, Google Meet, Zoom or Microsoft Teams"
        )
    if "seat_count" in changes:
        _still_coming(row)
        if changes["seat_count"] < len(active_learners(row)):
            raise Problem(409, "seats_taken", "More seats than this are already taken")
    if accounts.apply_changes(row, changes):
        row.version += 1
        _note(session, row, "session.updated", me)
        session.flush()
    return row


def _may_link(link: str | None) -> bool:
    return link is None or MEETING_LINK.fullmatch(link) is not None


def clear_links(session: Session, user_id: uuid.UUID) -> None:
    """Remove the meeting links of someone who deletes their account, in every space (D83).

    A personal meeting room can identify someone, and only the teacher or host can set a link.
    """
    s = LearningSession
    theirs = select(Membership.id).where(Membership.user_id == user_id)
    query = select(s.id).where(s.teacher_id.in_(theirs), s.meeting_link.is_not(None))
    ids = list(session.scalars(query.order_by(s.id).with_for_update()))
    session.execute(update(s).where(s.id.in_(ids)).values(meeting_link=None))


@dataclass(frozen=True)
class Effects:
    """What cancelling would do, or has done."""

    ends_session: bool
    affected: list[Membership]


def effects_of(row: LearningSession, me_id: uuid.UUID) -> Effects:
    """The teacher ends the session. A learner gives up a seat, which ends it if they are last."""
    learners = [seat.learner for seat in row.seats if seat.status == "active"]
    if row.teacher_id == me_id:
        return Effects(True, learners)
    return Effects(len(learners) == 1, [row.teacher])


def preview_cancel(
    session: Session, me: Membership, id_: uuid.UUID
) -> tuple[LearningSession, Effects]:
    row = get_session(session, me, id_)
    _still_coming(row)
    return row, effects_of(row, me.id)


def cancel(
    session: Session, me: Membership, id_: uuid.UUID, version: int
) -> tuple[LearningSession, Effects]:
    """Cancel, or give up a seat. The version proves that the person saw who is affected."""
    row = get_session(session, me, id_, lock=True)
    _still_coming(row)
    if row.version != version:
        raise Stale(row)
    return row, _withdraw(session, row, me.id, me)


def _withdraw(
    session: Session, row: LearningSession, leaver_id: uuid.UUID, actor: Membership
) -> Effects:
    effects = effects_of(row, leaver_id)
    released = [row.teacher] if effects.ends_session else []
    for seat in row.seats:
        if seat.status != "active":
            continue
        if seat.learner_id == leaver_id:
            seat.status = "left"
            _note(session, row, "seat.left", actor)
            released.append(seat.learner)
        elif effects.ends_session:
            seat.status = "released"
            released.append(seat.learner)
    if effects.ends_session:
        _finish(session, row, "cancelled", actor)
    else:
        row.version += 1
    session.execute(
        update(Booking)
        .where(Booking.session_id == row.id, Booking.status == "active")
        .where(Booking.user_id.in_([person.user_id for person in released]))
        .values(status="released")
    )
    session.flush()
    return effects


def keep(session: Session, me: Membership, id_: uuid.UUID) -> LearningSession:
    """The teacher says that this half of a swap still stands, although the other is cancelled."""
    row = get_session(session, me, id_, lock=True)
    if row.teacher_id != me.id:
        raise Problem(403, "not_allowed", "Only the teacher can decide this")
    other = other_halves(session, [row]).get(row.id)
    if other is None or other.status != "cancelled":
        raise Problem(409, "nothing_to_decide", "The other half of this swap is not cancelled")
    _still_coming(row)
    if row.kept_at is None:
        row.kept_at = clock.now()
        row.version += 1
        _note(session, row, "session.kept", me)
        session.flush()
    return row


# --- Afterwards -------------------------------------------------------------------------


def reflect(
    session: Session,
    me: Membership,
    id_: uuid.UUID,
    *,
    happened: bool,
    note: str | None,
    new_level: int | None,
) -> LearningSession:
    """Say whether a session took place. Enough matching answers decide it."""
    row = get_session(session, me, id_)
    people = accounts.lock_members(session, me.space_id, {row.teacher_id, *active_learners(row)})
    row = get_session(session, me, id_, lock=True)
    if status_now(row) in {"cancelled", "not_held", "unconfirmed"}:
        raise _final(row)
    if row.ends_at > clock.now():
        raise Problem(409, "not_finished", "This session has not finished yet")
    if row.kind == "teach" and row.teacher_id == me.id and new_level is not None:
        raise Problem(422, "invalid_level", "Only learners record a new level")
    answers = {r.author_id: r for r in reflections_of(session, [row.id])[row.id]}
    mine = answers.get(me.id)
    if row.status == "completed" and mine and mine.happened != happened:
        raise _final(row)
    if mine is None:
        mine = Reflection(session_id=row.id, author_id=me.id, happened=happened)
        session.add(mine)
        answers[me.id] = mine
        _note(session, row, "reflection.added", me)
        changed = True
    else:
        changed = accounts.apply_changes(mine, {"happened": happened})
    if accounts.apply_changes(mine, {"note": note, "new_level": new_level}) or changed:
        row.version += 1
    session.flush()

    was_complete = row.status == "completed"
    if not was_complete:
        learners = [answers[id_].happened for id_ in active_learners(row) if id_ in answers]
        # Someone who has left the space can no longer answer, so nobody waits for them.
        waiting = {id_ for id_ in active_learners(row) if id_ in people} - answers.keys()
        teacher = answers[row.teacher_id].happened if row.teacher_id in answers else None
        if teacher is True and any(learners):
            _finish(session, row, "completed", me)
        elif teacher is False and learners and not any(learners) and not waiting:
            _finish(session, row, "not_held", me)
    if row.status == "completed":
        for author, answer in answers.items():
            # Earlier answers were already used when the session became complete.
            if (author == me.id or not was_complete) and author in people and answer.happened:
                profiles.raise_level(session, people[author], row.skill_id, answer.new_level or 0)
    session.flush()
    return row


# --- Leaving a space --------------------------------------------------------------------


def _coming(session: Session, member_id: uuid.UUID, *, lock: bool = False) -> list[LearningSession]:
    s = LearningSession
    seat = select(Seat.session_id).where(Seat.learner_id == member_id, Seat.status == "active")
    ids = select(s.id).where(
        s.status == "confirmed",
        s.starts_at > clock.now(),
        or_(s.teacher_id == member_id, s.id.in_(seat)),
    )
    ids = ids.order_by(s.id)
    found = list(session.scalars(ids.with_for_update() if lock else ids))
    query = _full().where(s.id.in_(found), s.status == "confirmed").order_by(s.id)
    return list(session.scalars(query.execution_options(populate_existing=True)))


@dataclass(frozen=True)
class Leaving:
    sessions_cancelled: int
    seats_given_up: int  # In sessions that go ahead with other learners
    people_affected: int


def _summary(leaver_id: uuid.UUID, effects: list[Effects]) -> Leaving:
    ended = sum(e.ends_session for e in effects)
    people = {person.id for e in effects for person in e.affected} - {leaver_id}
    return Leaving(ended, len(effects) - ended, len(people))


def preview_leaving(session: Session, member_id: uuid.UUID) -> Leaving:
    return _summary(member_id, [effects_of(row, member_id) for row in _coming(session, member_id)])


def withdraw_from_all(session: Session, actor: Membership, leaver: Membership) -> Leaving:
    """Cancel or give up every coming session. Sessions that have started stay as they are.

    The leaver's own notes about past sessions are deleted, because they could no longer do it.
    """
    effects = [
        _withdraw(session, row, leaver.id, actor)
        for row in _coming(session, leaver.id, lock=True)
        if row.teacher_id == leaver.id or leaver.id in active_learners(row)
    ]
    session.execute(update(Reflection).where(Reflection.author_id == leaver.id).values(note=None))
    return _summary(leaver.id, effects)


# --- Waiting for someone ----------------------------------------------------------------


@dataclass(frozen=True)
class Waiting:
    to_confirm: int
    to_decide: int
    cancelled_on_you: int


def count_waiting(session: Session, me: Membership) -> Waiting:
    s, now = LearningSession, clock.now()
    answered = select(Reflection.session_id).where(Reflection.author_id == me.id)
    ended = _full().where(
        _mine(me), s.status == "confirmed", s.ends_at <= now, s.id.not_in(answered)
    )
    to_confirm = [row for row in session.scalars(ended) if status_now(row) == "confirmed"]
    coming = _full().where(_mine(me), s.starts_at > now)
    kept = [
        row
        for row in session.scalars(coming.where(s.status == "confirmed", s.swap_id.is_not(None)))
        if row.teacher_id == me.id and row.kept_at is None
    ]
    others = other_halves(session, kept)
    # When a teacher cancels, the learners' seats are released. When the last learner leaves,
    # no seat is, so it was not the teacher's own doing.
    lost = [
        row
        for row in session.scalars(coming.where(s.status == "cancelled"))
        if row.teacher_id != me.id or all(seat.status != "released" for seat in row.seats)
    ]
    return Waiting(
        to_confirm=len(to_confirm),
        to_decide=sum(other.status == "cancelled" for other in others.values()),
        cancelled_on_you=len(lost),
    )


# --- For discovery ----------------------------------------------------------------------


@dataclass(frozen=True)
class Lost:
    """A session that was cancelled for one of its learners."""

    kind: SessionKind
    id: uuid.UUID
    other_id: uuid.UUID  # Who taught, or who would have learned with them
    skill_id: uuid.UUID
    starts_at: datetime
    ends_at: datetime


def get_lost(session: Session, me: Membership, id_: uuid.UUID) -> Lost:
    row = get_session(session, me, id_)
    # Learning together has no teacher. A seat that was given up means that the other person left.
    left = row.kind == "together" and any(seat.status == "left" for seat in row.seats)
    if row.status != "cancelled" or (row.teacher_id == me.id and not left):
        raise Problem(409, "not_affected", "Replacements are for learners of a cancelled session")
    other = row.seats[0].learner_id if left else row.teacher_id
    return Lost(row.kind, row.id, other, row.skill_id, row.starts_at, row.ends_at)


@dataclass(frozen=True)
class Connection:
    """What exists between one person and another, as the person asking sees it."""

    person_id: uuid.UUID
    skill_id: uuid.UUID
    state: str  # requested, confirmed or completed
    i_teach: bool
    kind: SessionKind = "teach"


def session_connections(session: Session, me: Membership) -> set[Connection]:
    found = set()
    query = _full().where(_mine(me), LearningSession.status.in_(["confirmed", "completed"]))
    for row in session.scalars(query):
        if status_now(row) == "unconfirmed":
            continue
        learners = active_learners(row)
        if row.teacher_id == me.id:
            teach = row.kind == "teach"
            found |= {Connection(p, row.skill_id, row.status, teach, row.kind) for p in learners}
        elif me.id in learners:
            found.add(Connection(row.teacher_id, row.skill_id, row.status, False, row.kind))
    return found


# --- For activity (read only, without asking who looks) ---------------------------------


@dataclass(frozen=True)
class Facts:
    """One session, for XP and notices. Nothing anyone wrote."""

    id: uuid.UUID
    space_id: uuid.UUID
    skill_id: uuid.UUID
    kind: str
    status: str
    starts_at: datetime
    swap_id: uuid.UUID | None
    teacher_id: uuid.UUID
    learners: list[uuid.UUID]  # With an active seat
    released: list[uuid.UUID]  # Lost their seat when the session was cancelled
    confirmed: set[uuid.UUID]  # Said that it took place


def facts_of(session: Session, id_: uuid.UUID) -> Facts:
    row = session.get_one(LearningSession, id_)
    seats = session.execute(
        select(Seat.learner_id, Seat.status)
        .where(Seat.session_id == id_)
        .order_by(Seat.created_at, Seat.id)
    ).all()
    confirmed = session.scalars(
        select(Reflection.author_id).where(Reflection.session_id == id_, Reflection.happened)
    )
    return Facts(
        id=row.id,
        space_id=row.space_id,
        skill_id=row.skill_id,
        kind=row.kind,
        status=row.status,
        starts_at=row.starts_at,
        swap_id=row.swap_id,
        teacher_id=row.teacher_id,
        learners=[member for member, status in seats if status == "active"],
        released=[member for member, status in seats if status == "released"],
        confirmed=set(confirmed),
    )


def halves_of(session: Session, swap_id: uuid.UUID) -> list[Facts]:
    query = select(LearningSession.id).where(LearningSession.swap_id == swap_id)
    return [facts_of(session, id_) for id_ in session.scalars(query.order_by(LearningSession.id))]


@dataclass(frozen=True)
class Asked:
    sender_id: uuid.UUID
    recipient_id: uuid.UUID
    skill_id: uuid.UUID
    second_half: bool  # Of a swap, which is one thing to the people in it


def request_facts(session: Session, id_: uuid.UUID) -> Asked:
    row = session.get_one(SessionRequest, id_)
    second = session.scalar(select(Swap.id).where(Swap.second_request_id == id_))
    return Asked(row.sender_id, row.recipient_id, row.skill_id, second is not None)


def second_request_of(session: Session, swap_id: uuid.UUID) -> uuid.UUID:
    return session.get_one(Swap, swap_id).second_request_id


def unanswered(session: Session, member_ids: list[uuid.UUID]) -> list[Facts]:
    """Sessions that are over and still wait for one of these people to answer."""
    s, now = LearningSession, clock.now()
    seat = select(Seat.session_id).where(Seat.learner_id.in_(member_ids), Seat.status == "active")
    answered = select(Reflection.session_id).where(Reflection.author_id.in_(member_ids))
    query = (
        select(s.id)
        .where(or_(s.teacher_id.in_(member_ids), s.id.in_(seat)), s.id.not_in(answered))
        .where(s.status == "confirmed", s.ends_at <= now, s.ends_at > now - TIME_TO_ANSWER)
        .order_by(s.ends_at.desc(), s.id)
        .limit(20)
    )
    return [facts_of(session, id_) for id_ in session.scalars(query)]
