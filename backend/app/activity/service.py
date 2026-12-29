"""Learning log, XP, streaks, achievements, leaderboard and notifications.

XP is written once and only added to. Matching never reads it, and nobody can read another
person's total, log or streak. A person's row is locked before their XP is counted, after any
membership or session lock that the caller holds, so limits hold when two things happen at once.
"""

import uuid
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy import and_, delete, func, or_, select, update
from sqlalchemy.orm import Session, joinedload

from app import clock
from app.about import service as about
from app.accounts import service as accounts
from app.accounts.models import Membership
from app.activity import rules
from app.activity.models import LearningLog, Notification, XpEvent
from app.errors import Problem, not_found
from app.events import service as events
from app.network import service as network
from app.profiles import service as profiles
from app.profiles.models import Skill
from app.sessions import service as sessions

KEPT_NOTICES = 100
GOAL_AGE = timedelta(days=7)
CALENDAR_WEEKS = 26
BOARD_NEEDS = 5
BOARD_PLACES = 10
_ACHIEVEMENT_IDS = uuid.UUID("2b0a3f1e-6c43-4d6e-9a1f-6f0f5b9d1a37")


def today_in(time_zone: str, moment: datetime | None = None) -> date:
    return (moment or clock.now()).astimezone(ZoneInfo(time_zone)).date()


def _members(session: Session, ids: Iterable[uuid.UUID]) -> dict[uuid.UUID, Membership]:
    query = select(Membership).where(Membership.id.in_(set(ids)))
    return {m.id: m for m in session.scalars(query.options(joinedload(Membership.user)))}


def _memberships_of(session: Session, user_id: uuid.UUID) -> list[Membership]:
    query = select(Membership).where(Membership.user_id == user_id, Membership.status == "active")
    return list(session.scalars(query.options(joinedload(Membership.user))))


# --- Writing XP -------------------------------------------------------------------------


def _history(session: Session, user_id: uuid.UUID) -> list[XpEvent]:
    query = select(XpEvent).where(XpEvent.user_id == user_id)
    return list(session.scalars(query.order_by(XpEvent.day, XpEvent.created_at)))


def _award(
    session: Session,
    user_id: uuid.UUID,
    kind: str,
    source: str,
    day: date,
    *,
    space_id: uuid.UUID | None = None,
    skill_id: uuid.UUID | None = None,
    partner_id: uuid.UUID | None = None,
    worth: bool = True,
) -> None:
    """Write one entry, once. The caller has locked the person's row.

    When a limit is reached, or `worth` is false, it is written with no points.
    """
    history = _history(session, user_id)
    if any(e.kind == kind and e.source == source for e in history):
        return
    before = {a.code for a in rules.achievements(history) if a.earned_on}
    row = XpEvent(
        user_id=user_id,
        kind=kind,
        source=source,
        day=day,
        points=rules.points_for(kind, day, history) if worth else 0,
        space_id=space_id,
        skill_id=skill_id,
        partner_id=partner_id,
        created_at=clock.now(),
    )
    session.add(row)
    session.flush()
    for item in rules.achievements([*history, row]):
        if item.earned_on and item.code not in before:
            _notify(session, user_id, "achievement", uuid.uuid5(_ACHIEVEMENT_IDS, item.code))


def _pair_is_full(
    session: Session, one: uuid.UUID, other: uuid.UUID, source: str, day: date
) -> bool:
    """Whether two people have had XP together as often as the limit allows, either way round."""
    x = XpEvent
    query = (
        select(x.source, func.min(x.day))
        .where(x.kind.in_(rules.SESSION_KINDS), x.points > 0, x.source != source)
        .where(
            or_(
                and_(x.user_id == one, x.partner_id == other),
                and_(x.user_id == other, x.partner_id == one),
            )
        )
        .group_by(x.source)
    )
    return rules.pair_is_full(day, [first for _, first in session.execute(query)])


def _award_session(session: Session, id_: uuid.UUID, only: uuid.UUID | None = None) -> None:
    """XP for those who said that a completed session took place. `only` is a late answer."""
    facts = sessions.facts_of(session, id_)
    if facts.status != "completed":
        return
    halves = sessions.halves_of(session, facts.swap_id) if facts.swap_id else []
    everyone = {facts.teacher_id, *facts.learners, *(h.teacher_id for h in halves)}
    members = _members(session, everyone)
    accounts.lock_users(session, {m.user_id for m in members.values()})

    confirmed = [m for m in facts.learners if m in facts.confirmed]
    source = str(facts.id)

    def give(member_id: uuid.UUID, kind: str, partners: list[uuid.UUID]) -> None:
        member = members[member_id]
        if member.user.deleted_at or not partners:
            return
        day = today_in(member.user.time_zone, facts.starts_at)
        others = [members[p].user_id for p in partners]
        free = [p for p in others if not _pair_is_full(session, member.user_id, p, source, day)]
        known = {e.partner_id for e in _history(session, member.user_id)}
        choice = sorted(free, key=lambda p: p in known) or others
        _award(
            session,
            member.user_id,
            kind,
            source,
            day,
            space_id=facts.space_id,
            skill_id=facts.skill_id,
            partner_id=choice[0],
            worth=bool(free),
        )

    together = facts.kind == "together"
    if facts.teacher_id in facts.confirmed and only in (None, facts.teacher_id):
        give(facts.teacher_id, "together" if together else "taught", confirmed)
    for learner in confirmed:
        if only in (None, learner):
            give(learner, "together" if together else "learned", [facts.teacher_id])
    _award_swap(session, halves, members)


def _award_swap(
    session: Session, halves: list[sessions.Facts], members: dict[uuid.UUID, Membership]
) -> None:
    """A little more for each of the two, once both halves of their swap are confirmed."""
    if len(halves) != 2 or any(h.status != "completed" for h in halves):
        return
    ids = {str(h.id) for h in halves}
    for half in halves:
        member = members[half.teacher_id]
        if member.user.deleted_at or any(half.teacher_id not in h.confirmed for h in halves):
            continue
        history = _history(session, member.user_id)
        _award(
            session,
            member.user_id,
            "swap",
            str(half.swap_id),
            today_in(member.user.time_zone, max(h.starts_at for h in halves)),
            space_id=half.space_id,
            # Nothing on top of sessions that the limits left without points
            worth=any(e.source in ids and e.points > 0 for e in history),
        )


def _award_goal(session: Session, id_: uuid.UUID, space_id: uuid.UUID | None) -> None:
    goal = profiles.goal_facts(session, id_)
    if goal.status != "achieved" or clock.now() - goal.created_at < GOAL_AGE:
        return
    member = _members(session, [goal.membership_id])[goal.membership_id]
    accounts.lock_users(session, {member.user_id})
    day = today_in(member.user.time_zone)
    _award(
        session,
        member.user_id,
        "goal",
        str(id_),
        day,
        space_id=space_id,
        skill_id=goal.skill_id,
    )


def _award_profile(session: Session, user_id: uuid.UUID) -> None:
    """A name, a language, and in one community a skill and some free time."""
    done = select(XpEvent.id).where(XpEvent.user_id == user_id, XpEvent.kind == "profile")
    if session.scalar(done) is not None or not about.has_languages(session, user_id):
        return
    mine = _memberships_of(session, user_id)
    if not mine or not profiles.has_skill_and_time(session, [m.id for m in mine]):
        return
    accounts.lock_users(session, {user_id})
    _award(session, user_id, "profile", "profile", today_in(mine[0].user.time_zone))


def has_finished(session: Session, user_id: uuid.UUID, resource_id: uuid.UUID) -> bool:
    """Whether they ever said so, even if they took it back."""
    query = select(XpEvent.id).where(
        XpEvent.user_id == user_id, XpEvent.kind == "resource", XpEvent.source == str(resource_id)
    )
    return session.scalar(query) is not None


def award_resource(
    session: Session,
    user_id: uuid.UUID,
    time_zone: str,
    resource_id: uuid.UUID,
    skill_id: uuid.UUID,
) -> None:
    accounts.lock_users(session, {user_id})
    day = today_in(time_zone)
    _award(session, user_id, "resource", str(resource_id), day, skill_id=skill_id)


# --- What happened ----------------------------------------------------------------------


ANSWERS = {
    "request.accepted", "request.declined", "swap.accepted", "swap.declined",
    "contact.accepted", "contact.declined",
}  # fmt: skip


def after_event(
    session: Session,
    type_: str,
    *,
    actor_id: uuid.UUID | None,
    subject_id: uuid.UUID,
    space_id: uuid.UUID | None,
) -> None:
    """Called for everything that app/events records, in the same transaction.

    XP and notifications start here, so no other module needs to know about them.
    """
    if type_ in ANSWERS and actor_id:
        # Who answered has seen it.
        session.execute(
            update(Notification)
            .where(
                Notification.user_id == actor_id,
                Notification.subject_id == subject_id,
                Notification.read_at.is_(None),
            )
            .values(read_at=clock.now())
        )
    match type_:
        case "request.sent" | "request.accepted" | "request.declined":
            _request_notice(session, type_, actor_id, subject_id, space_id)
        case "swap.proposed" | "swap.accepted" | "swap.declined":
            # A swap is two requests. Its people hear about it once.
            second = sessions.second_request_of(session, subject_id)
            if type_ == "swap.proposed":
                session.execute(delete(Notification).where(Notification.subject_id == second))
        case "seat.joined":
            facts = sessions.facts_of(session, subject_id)
            _tell_members(session, "seat_taken", [facts.teacher_id], actor_id, facts.id, space_id)
        case "session.cancelled":
            facts = sessions.facts_of(session, subject_id)
            people = [facts.teacher_id, *facts.released]
            _tell_members(session, "session_cancelled", people, actor_id, facts.id, space_id)
        case "session.completed":
            facts = sessions.facts_of(session, subject_id)
            people = [facts.teacher_id, *facts.learners]
            _award_session(session, subject_id)
            _tell_members(session, "session_completed", people, actor_id, facts.id, space_id)
        case "reflection.added":
            # Only an answer that arrives after the session was settled. The others are
            # counted together when it becomes complete.
            facts = sessions.facts_of(session, subject_id)
            if facts.status == "completed":
                members = _members(session, [facts.teacher_id, *facts.learners])
                mine = [m.id for m in members.values() if m.user_id == actor_id]
                if mine:
                    _award_session(session, subject_id, only=mine[0])
        case "goal.updated":
            _award_goal(session, subject_id, space_id)
        case "member_skill.added" | "availability.replaced" | "profile.updated" | "user.updated":
            if actor_id:
                _award_profile(session, actor_id)
        case "member.left" | "member.removed":
            # Joining a community again does not put anyone back on its leaderboard.
            session.execute(
                update(Membership).where(Membership.id == subject_id).values(on_leaderboard=False)
            )
        case "contact.sent" | "contact.accepted":
            contact = network.contact_facts(session, subject_id)
            sent = type_ == "contact.sent"
            to = contact.recipient_id if sent else contact.sender_id
            if to != actor_id and actor_id not in network.hidden_from(session, to, "discovery"):
                kind = "contact_received" if sent else "contact_accepted"
                _notify(session, to, kind, subject_id, space_id)


# --- Notifications ----------------------------------------------------------------------


def _request_notice(
    session: Session,
    type_: str,
    actor_id: uuid.UUID | None,
    id_: uuid.UUID,
    space_id: uuid.UUID | None,
) -> None:
    asked = sessions.request_facts(session, id_)
    if asked.second_half:
        return
    to, kind = {
        "request.sent": (asked.recipient_id, "request_received"),
        "request.accepted": (asked.sender_id, "request_accepted"),
        "request.declined": (asked.sender_id, "request_declined"),
    }[type_]
    _tell_members(session, kind, [to], actor_id, id_, space_id)


def _tell_members(
    session: Session,
    kind: str,
    member_ids: list[uuid.UUID],
    actor_id: uuid.UUID | None,
    subject_id: uuid.UUID,
    space_id: uuid.UUID | None,
) -> None:
    """Never about their own act, and never from someone hidden by a block."""
    hidden = network.hidden_from(session, actor_id, "community") if actor_id else set()
    for member in _members(session, member_ids).values():
        if member.status == "active" and member.user_id not in {actor_id, *hidden}:
            _notify(session, member.user_id, kind, subject_id, space_id)


def _notify(
    session: Session,
    user_id: uuid.UUID,
    kind: str,
    subject_id: uuid.UUID,
    space_id: uuid.UUID | None = None,
) -> None:
    session.add(Notification(user_id=user_id, kind=kind, subject_id=subject_id, space_id=space_id))
    session.flush()
    n = Notification
    old = (
        select(n.id)
        .where(n.user_id == user_id)
        .order_by(n.created_at.desc(), n.id)
        .offset(KEPT_NOTICES)
        # A row that another transaction is already removing can be left to it.
        .with_for_update(skip_locked=True)
    )
    session.execute(delete(n).where(n.id.in_(old)))


@dataclass(frozen=True)
class Person:
    id: uuid.UUID
    display_name: str
    portrait: str | None


@dataclass(frozen=True)
class Notice:
    id: uuid.UUID
    kind: str
    space_id: uuid.UUID | None
    subject_id: uuid.UUID | None
    person: Person | None
    skill: tuple[uuid.UUID, str] | None
    achievement: str | None
    read: bool
    created_at: datetime


def _person(member: Membership) -> Person:
    return Person(member.id, member.user.display_name, member.user.portrait)


def _skill_names(session: Session, ids: Iterable[uuid.UUID]) -> dict[uuid.UUID, str]:
    query = select(Skill.id, Skill.name).where(Skill.id.in_(set(ids)))
    return {id_: name for id_, name in session.execute(query)}


def list_notices(session: Session, user_id: uuid.UUID) -> tuple[list[Notice], int]:
    """Newest first, and how many are unread. Sessions to confirm are worked out now."""
    mine = {m.space_id: m for m in _memberships_of(session, user_id)}
    n = Notification
    rows = [
        row
        for row in session.scalars(
            select(n).where(n.user_id == user_id).order_by(n.created_at.desc(), n.id)
        )
        # Nothing more is shown from a community that the person has left.
        if row.space_id is None or row.space_id in mine
    ]
    actors = events.actors_of(session, {r.subject_id for r in rows if r.subject_id})
    achievement_codes = {uuid.uuid5(_ACHIEVEMENT_IDS, code): code for code in rules.NEEDED}
    waiting = sessions.unanswered(session, [m.id for m in mine.values()])
    hidden = network.hidden_from(session, user_id, "community")
    strangers = network.hidden_from(session, user_id, "discovery")

    skills: dict[uuid.UUID, uuid.UUID] = {}  # Subject to skill
    contacts: dict[uuid.UUID, uuid.UUID] = {}  # Subject to the other user
    actor_of: dict[uuid.UUID, uuid.UUID] = {}  # Notice to user
    for row in rows:
        if row.kind == "achievement" or row.subject_id is None:
            continue
        actor = actors.get((row.subject_id, row.created_at))
        if actor:
            actor_of[row.id] = actor
        if row.subject_id in skills:
            continue
        if row.kind.startswith("contact"):
            contact = network.contact_facts(session, row.subject_id)
            skills[row.subject_id] = contact.skill_id
            sender, recipient = contact.sender_id, contact.recipient_id
            contacts[row.subject_id] = recipient if sender == user_id else sender
        elif row.kind.startswith("request"):
            skills[row.subject_id] = sessions.request_facts(session, row.subject_id).skill_id
        else:
            skills[row.subject_id] = sessions.facts_of(session, row.subject_id).skill_id

    people = _members(session, [m for f in waiting for m in (f.teacher_id, *f.learners)])
    query = select(Membership).where(
        Membership.user_id.in_(set(actor_of.values())), Membership.space_id.in_(mine)
    )
    by_place = {
        (m.space_id, m.user_id): m
        for m in session.scalars(query.options(joinedload(Membership.user)))
    }
    public = network.public_names(session, set(contacts.values()))
    names = _skill_names(session, [*skills.values(), *(f.skill_id for f in waiting)])

    def skill(id_: uuid.UUID | None) -> tuple[uuid.UUID, str] | None:
        return (id_, names[id_]) if id_ else None

    found = []
    for f in waiting:
        my_id = mine[f.space_id].id
        other = f.teacher_id if f.teacher_id != my_id else next(iter(f.learners), None)
        if other and people[other].user_id not in hidden:
            found.append(
                Notice(
                    uuid.uuid5(f.id, "please_confirm"),
                    "please_confirm",
                    f.space_id,
                    f.id,
                    _person(people[other]),
                    skill(f.skill_id),
                    None,
                    False,
                    f.starts_at,
                )
            )
    for row in rows:
        person, other_user = None, None
        if row.kind.startswith("contact") and row.subject_id:
            other_user = contacts[row.subject_id]
            if other_user in public:
                person = Person(*public[other_user], None)
        elif row.id in actor_of and row.space_id:
            other_user = actor_of[row.id]
            if member := by_place.get((row.space_id, other_user)):
                person = _person(member)
        if other_user in (strangers if row.kind.startswith("contact") else hidden):
            continue
        found.append(
            Notice(
                row.id,
                row.kind,
                row.space_id,
                None if row.kind == "achievement" else row.subject_id,
                person,
                skill(skills.get(row.subject_id)) if row.subject_id else None,
                achievement_codes.get(row.subject_id) if row.subject_id else None,
                row.read_at is not None,
                row.created_at,
            )
        )
    found.sort(key=lambda item: item.created_at, reverse=True)
    return found, sum(not item.read for item in found)


def mark_read(session: Session, user_id: uuid.UUID, ids: list[uuid.UUID] | None) -> None:
    """Without ids, everything. Ids of other people's notices are ignored."""
    n = Notification
    query = update(n).where(n.user_id == user_id, n.read_at.is_(None))
    if ids is not None:
        query = query.where(n.id.in_(ids))
    session.execute(query.values(read_at=clock.now()))


# --- Learning log and progress ----------------------------------------------------------


def _visible_skill(session: Session, user_id: uuid.UUID, skill_id: uuid.UUID) -> None:
    spaces = [m.space_id for m in _memberships_of(session, user_id)]
    query = select(Skill.id).where(
        Skill.id == skill_id, or_(Skill.space_id.is_(None), Skill.space_id.in_(spaces))
    )
    if session.scalar(query) is None:
        raise Problem(422, "unknown_skill", "This skill is not on your lists")


@dataclass(frozen=True)
class Log:
    day: date
    minutes: int
    skill: tuple[uuid.UUID, str] | None
    note: str | None


def _log_of(session: Session, user_id: uuid.UUID, day: date) -> Log | None:
    query = select(LearningLog).where(LearningLog.user_id == user_id, LearningLog.day == day)
    row = session.scalar(query)
    if row is None:
        return None
    names = _skill_names(session, [row.skill_id] if row.skill_id else [])
    skill = (row.skill_id, names[row.skill_id]) if row.skill_id else None
    return Log(row.day, row.minutes, skill, row.note)


def write_log(
    session: Session,
    user_id: uuid.UUID,
    time_zone: str,
    day: date,
    *,
    minutes: int,
    skill_id: uuid.UUID | None,
    note: str | None,
) -> Log:
    """Say what you worked on, today or yesterday. Saying it again replaces it."""
    accounts.lock_users(session, {user_id})
    today = today_in(time_zone)
    if not today - timedelta(days=1) <= day <= today:
        raise Problem(422, "invalid_day", "You can log today or yesterday")
    if skill_id:
        _visible_skill(session, user_id, skill_id)
    query = select(LearningLog).where(LearningLog.user_id == user_id, LearningLog.day == day)
    row = session.scalar(query)
    if row is None:
        row = LearningLog(user_id=user_id, day=day)
        session.add(row)
    row.minutes, row.skill_id, row.note = minutes, skill_id, note
    session.flush()
    _award(session, user_id, "log", day.isoformat(), day, skill_id=skill_id)
    log = _log_of(session, user_id, day)
    if log is None:
        raise not_found()
    return log


@dataclass(frozen=True)
class Progress:
    xp: int
    rank: tuple[int, int, int | None]
    xp_today: int
    today: date
    streak: rules.Streak
    days: list[tuple[date, int, list[str]]]
    recent: list[tuple[date, str, int, tuple[uuid.UUID, str] | None]]
    achievements: list[rules.Achievement]
    log: Log | None


def progress(session: Session, user_id: uuid.UUID, time_zone: str) -> Progress:
    """Everything is worked out from the entries, so nothing can fall out of step."""
    history = _history(session, user_id)
    today = today_in(time_zone)
    total = sum(e.points for e in history)
    by_day: dict[date, list[XpEvent]] = {}
    for entry in history:
        by_day.setdefault(entry.day, []).append(entry)
    active = {e.day for e in history if e.kind in rules.ACTIVE_KINDS}
    first = today - timedelta(weeks=CALENDAR_WEEKS)
    latest = sorted(history, key=lambda e: (e.created_at, e.day), reverse=True)[:20]
    names = _skill_names(session, [e.skill_id for e in latest if e.skill_id])
    return Progress(
        xp=total,
        rank=rules.rank(total),
        xp_today=sum(e.points for e in by_day.get(today, [])),
        today=today,
        streak=rules.streak(active, today)[0],
        days=[
            (day, sum(e.points for e in rows), sorted({e.kind for e in rows}))
            for day, rows in sorted(by_day.items())
            if day in active and day > first
        ],
        recent=[
            (e.day, e.kind, e.points, (e.skill_id, names[e.skill_id]) if e.skill_id else None)
            for e in latest
        ],
        achievements=rules.achievements(history),
        log=_log_of(session, user_id, today),
    )


# --- Leaderboard ------------------------------------------------------------------------


@dataclass(frozen=True)
class Place:
    place: int
    person: Person
    xp: int


@dataclass(frozen=True)
class Board:
    joined: bool
    week_start: date
    shown: bool
    top: list[Place]
    me: Place | None


def leaderboard(session: Session, me: Membership) -> Board:
    """This week's XP from sessions confirmed here, among those who joined.

    Someone who has not joined learns nothing, not even how many others have.
    """
    if me.space.kind == "pair":
        raise not_found()
    zone = me.space.time_zone
    start, end = clock.week_of(clock.now(), zone)
    empty = Board(me.on_leaderboard, today_in(zone, start), False, [], None)
    if not me.on_leaderboard:
        return empty
    x = XpEvent
    total = func.sum(x.points)
    rows = session.execute(
        select(Membership.id, total)
        .join(x, and_(x.user_id == Membership.user_id, x.space_id == Membership.space_id))
        .where(Membership.space_id == me.space_id, Membership.status == "active")
        .where(Membership.on_leaderboard, x.kind.in_(rules.BOARD_KINDS))
        .where(x.created_at >= start, x.created_at < end)
        .group_by(Membership.id)
        .having(total > 0)
    ).all()
    members = _members(session, [id_ for id_, _ in rows])
    hidden = network.hidden_from(session, me.user_id, "community")
    scores = [(members[id_], int(xp)) for id_, xp in rows if members[id_].user_id not in hidden]
    if len(scores) < BOARD_NEEDS:
        return empty
    scores.sort(key=lambda s: (-s[1], s[0].user.display_name.casefold(), s[0].id))
    places = [
        Place(1 + sum(other > xp for _, other in scores), _person(member), xp)
        for member, xp in scores
    ]
    return Board(
        joined=True,
        week_start=empty.week_start,
        shown=True,
        top=[p for p in places if p.place <= BOARD_PLACES],
        me=next((p for p in places if p.person.id == me.id), None),
    )


def join_leaderboard(session: Session, me: Membership, joined: bool) -> Board:
    if me.space.kind == "pair":
        raise not_found()
    me.on_leaderboard = joined
    session.flush()
    return leaderboard(session, me)
