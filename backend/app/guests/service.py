"""Guests: entering, starting again, and what the invented people answer.

A guest gets a private copy of the sample, and uses the same routes and rules as everyone else.
Expired copies are removed when someone enters, so nothing needs to run in the background.
"""

import logging
import uuid
from collections.abc import Callable
from datetime import datetime, timedelta

from sqlalchemy import and_, case, delete, func, or_, select, text, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session, sessionmaker

from app import clock, ratelimit
from app.accounts.models import Membership, Space, User
from app.errors import Problem, not_found
from app.events.models import Event
from app.guests.models import Sandbox
from app.guests.schemas import Guest, GuestProfile
from app.network import contacts
from app.network.models import DiscoveryProfile
from app.profiles import service as profiles
from app.profiles.models import Skill
from app.sessions import asking
from app.sessions import service as sessions
from seeds import guests as copies

IDLE = timedelta(hours=2)
LONGEST = timedelta(hours=8)
USE_NOTED_EVERY = timedelta(minutes=1)
MAX_GUESTS = 200
REMOVED_AT_ONCE = 5
_COUNTING = 7_300_010  # Any number, for the lock in `check_room`

log = logging.getLogger("peerloom")


# --- How long a copy lives --------------------------------------------------------------


def _ends_at(sandbox: Sandbox) -> datetime:
    return min(sandbox.expires_at, sandbox.last_used_at + IDLE)


def guest_of(session: Session, user: User) -> Guest | None:
    """What `GET /me` says about a guest. Nothing for everyone else."""
    if user.sandbox_id is None:
        return None
    sandbox = session.get(Sandbox, user.sandbox_id)
    if sandbox is None:
        return None
    return Guest.model_validate(
        {
            "scenario": sandbox.scenario,
            "space_id": copies.space_id_of(sandbox.id),
            "expires_at": _ends_at(sandbox),
        }
    )


def still_open(session: Session, user: User) -> bool:
    """Whether this person may go on. Also notes, at most once a minute, that they are here."""
    if user.sandbox_id is None:
        return True
    now = clock.now()
    sandbox = session.get(Sandbox, user.sandbox_id)
    if sandbox is None or _ends_at(sandbox) <= now:
        return False
    if sandbox.last_used_at <= now - USE_NOTED_EVERY:
        # If another request is noting it now, that is enough. Nobody waits.
        mine = select(Sandbox.id).where(Sandbox.id == sandbox.id)
        if session.scalar(mine.with_for_update(skip_locked=True, key_share=True)):
            sandbox.last_used_at = now
            session.flush()
    return True


def count_change(session: Session, user: User) -> None:
    """Limit how much one guest can change. Call it for every request that is not a read.

    It counts in the caller's transaction, because a request must not hold two connections.
    """
    if user.sandbox_id is None:
        return
    r = ratelimit.RateLimit
    allowed, window = ratelimit.LIMITS["guest_changes"]
    now = func.now()
    expired = r.window_start < now - window
    count = session.scalar(
        insert(r)
        .values(key_hash=ratelimit._key("guest_changes", str(user.id)), window_start=now, count=1)
        .on_conflict_do_update(
            index_elements=[r.key_hash],
            set_={
                "count": case((expired, 1), else_=r.count + 1),
                "window_start": case((expired, now), else_=r.window_start),
            },
        )
        .returning(r.count)
    )
    if count is not None and count > allowed:
        raise Problem(429, "too_many_attempts", "Too many changes. Wait a few minutes.")


# --- Removing copies --------------------------------------------------------------------


def _remove(session: Session, sandbox_id: uuid.UUID) -> None:
    """Delete one copy and everything in it. The caller has locked it."""
    inside = select(Space.id).where(Space.sandbox_id == sandbox_id)
    # History can be deleted only in sample spaces, and every space of a guest is one.
    session.execute(
        update(Space)
        .where(Space.sandbox_id == sandbox_id, Space.is_sample.is_(False))
        .values(is_sample=True)
    )
    session.execute(delete(Event).where(Event.space_id.in_(inside)))
    session.execute(delete(Sandbox).where(Sandbox.id == sandbox_id))


def remove_expired(factory: sessionmaker[Session], limit: int | None = None) -> int:
    """Remove copies whose time is over, each in its own transaction.

    A copy that is locked, or that cannot be removed, is left for later. Nobody has to wait for
    it, and the person who is entering is never refused because of it.
    """
    try:  # Also the counts of their attempts: without accounts, nobody signs in to clear them.
        with factory.begin() as session:
            session.execute(text("SET LOCAL lock_timeout = '500ms'"))
            ratelimit.forget_old(session)
    except SQLAlchemyError as error:
        log.error("Old counts could not be removed: %s", type(error).__name__)
    removed, failed = 0, set[uuid.UUID]()
    while limit is None or (removed < limit and len(failed) < 20):
        now, id_ = clock.now(), None
        try:
            with factory.begin() as session:
                session.execute(text("SET LOCAL lock_timeout = '500ms'"))
                id_ = session.scalar(
                    select(Sandbox.id)
                    .where(or_(Sandbox.expires_at <= now, Sandbox.last_used_at <= now - IDLE))
                    .where(Sandbox.id.not_in(failed))
                    .order_by(Sandbox.expires_at)
                    .limit(1)
                    .with_for_update(skip_locked=True)
                )
                if id_ is None:
                    break
                _remove(session, id_)
            removed += 1
        except SQLAlchemyError as error:
            log.error("A guest copy could not be removed: %s", type(error).__name__)
            if id_ is None:
                break
            failed.add(id_)
    return removed


# --- Entering ---------------------------------------------------------------------------


def _count_live(session: Session) -> int:
    now = clock.now()
    live = and_(Sandbox.expires_at > now, Sandbox.last_used_at > now - IDLE)
    return session.scalar(select(func.count()).select_from(Sandbox).where(live)) or 0


def _full() -> Problem:
    return Problem(503, "demo_full", "Every guest place is taken. Try again in a few minutes.")


def check_room(session: Session) -> None:
    """Refuse the guest who came one too many. Call it last, because others wait from here on.

    Each guest is counted after the one before has been saved, so the limit is exact.
    """
    session.execute(select(func.pg_advisory_xact_lock(_COUNTING)))
    if _count_live(session) > MAX_GUESTS:
        raise _full()


def _check_skills(session: Session, guest: GuestProfile) -> GuestProfile:
    """Use the names from the shared list, whatever the browser sent."""
    ids = {ref.id for ref in guest.skill_refs()}
    query = select(Skill.id, Skill.name).where(Skill.id.in_(ids), Skill.space_id.is_(None))
    names = {id_: name for id_, name in session.execute(query)}
    if ids - names.keys():
        raise Problem(422, "unknown_skill", "Choose a skill from the shared list")
    guest = guest.model_copy(deep=True)
    for ref in guest.skill_refs():
        ref.name = names[ref.id]
    return guest


def enter(session: Session, guest: GuestProfile) -> tuple[User, copies.Copy]:
    """Make a private copy, with this person in it. The usual rules check what they entered."""
    if _count_live(session) >= MAX_GUESTS:
        raise _full()  # Early, before any work. `check_room` decides.
    guest = _check_skills(session, guest)
    now = clock.now()
    sandbox = Sandbox(
        id=uuid.uuid4(),
        scenario=guest.scenario,
        variant=guest.variant,
        profile=guest.model_dump(mode="json"),
        last_used_at=now,
        expires_at=now + LONGEST,
        created_at=now,
    )
    session.add(sandbox)
    session.flush()
    copy = copies.make_copy(session, sandbox.id, guest, now)
    sandbox.guest_id = copy.me.user_id
    me = session.get_one(Membership, copy.me.member_id)
    for item in guest.skills:
        values = item.model_dump(exclude={"skill"})
        profiles.add_my_skill(session, me, skill_id=item.skill.id, **values)
    for goal in guest.goals:
        row = profiles.add_goal(
            session, me, text=goal.text, skill_id=goal.skill.id, target_date=None
        )
        # Older than a week, so that reaching it counts, as it would for anyone.
        row.created_at = now - timedelta(days=10)
    if copy.week:
        profiles.replace_availability(session, me, guest.time_zone, list(copy.week))
    copies.publish(session, copy)
    return session.get_one(User, copy.me.user_id), copy


def leave(session: Session, user: User) -> GuestProfile | None:
    """Remove a guest's copy at once. Returns what they entered with, if it was still there."""
    if user.sandbox_id is None:
        return None
    sandbox = session.scalar(
        select(Sandbox)
        .where(Sandbox.id == user.sandbox_id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    if sandbox is None:
        return None
    profile = GuestProfile.model_validate(sandbox.profile)
    session.expunge_all()  # Nothing that was read may be saved again after this.
    _remove(session, sandbox.id)
    return profile


# --- Answers from invented people -------------------------------------------------------


def _find[T](session: Session, user: User, get: Callable[[Membership], T]) -> tuple[Membership, T]:
    """Look for something in the guest's club, and in their private pairs."""
    query = select(Membership).where(Membership.user_id == user.id, Membership.status == "active")
    for me in session.scalars(query.order_by(Membership.created_at)).all():
        try:
            return me, get(me)
        except Problem as problem:
            if problem.status != 404:
                raise
    raise not_found()


def _other(session: Session, me: Membership, one: uuid.UUID, two: uuid.UUID) -> Membership:
    return session.get_one(Membership, two if one == me.id else one)


def answer(session: Session, user: User, what: str, id_: uuid.UUID) -> None:
    """Let the other person accept, or confirm a session, by the rules that a real one follows.

    This works only for things that the guest takes part in. Everyone else in them is invented,
    because the database keeps every copy apart.
    """
    if user.sandbox_id is None:
        raise Problem(403, "not_a_guest", "Only guests can do this")
    if what == "contact":
        _answer_contact(session, user, id_)
    elif what == "request":
        me, request = _find(session, user, lambda m: asking.get_request(session, m, id_))
        asking.accept(session, _other(session, me, request.sender_id, request.recipient_id), id_)
    elif what == "swap":
        me, swap = _find(session, user, lambda m: asking.get_swap(session, m, id_))
        asking.accept_swap(session, _other(session, me, swap.proposer_id, swap.partner_id), id_)
    else:
        me, row = _find(session, user, lambda m: sessions.get_session(session, m, id_))
        answered = {r.author_id for r in sessions.reflections_of(session, [id_])[id_]}
        waiting = {row.teacher_id, *sessions.active_learners(row)} - {me.id} - answered
        if not waiting:
            raise Problem(409, "already_answered", "Nobody else has to confirm this session")
        for member_id in sorted(waiting):
            other = session.get_one(Membership, member_id)
            sessions.reflect(session, other, id_, happened=True, note=None, new_level=None)


def _answer_contact(session: Session, user: User, id_: uuid.UUID) -> None:
    """Agree as the invented person, and give the new pair their free time.

    A real person fills that in, because it is never copied from what they published.
    """
    contact = contacts.get_contact(session, user.id, id_)
    other = session.get_one(User, ({contact.sender_id, contact.recipient_id} - {user.id}).pop())
    space_id = contacts.accept(session, other, id_).space_id
    query = select(Membership).where(
        Membership.user_id == other.id, Membership.space_id == space_id
    )
    published = session.scalar(
        select(DiscoveryProfile.usual_times).where(DiscoveryProfile.user_id == other.id)
    )
    slots = copies.week_from(published or [])
    profiles.replace_availability(session, session.scalars(query).one(), other.time_zone, slots)
