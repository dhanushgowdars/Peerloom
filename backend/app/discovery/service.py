"""Turns stored rows into the engine's input, and remembers what was suggested."""

import hashlib
import uuid
from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta
from typing import Literal
from zoneinfo import ZoneInfo

from sqlalchemy import delete, func, or_, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app import clock
from app.accounts import service as accounts
from app.accounts.models import Membership
from app.discovery.models import Recommendation
from app.errors import Problem, not_found
from app.profiles import service as profiles
from app.profiles.models import Skill
from app.sessions import asking
from app.sessions import service as sessions
from app.sessions.service import Connection
from engine import RULES
from engine.graph import Lens, Link, View, WhatIf, around, shortest_path, what_if
from engine.model import Member, Space
from engine.suggest import Answer, Suggestion, suggest
from engine.week import make_week

KEPT_FOR = timedelta(days=30)


@dataclass(frozen=True)
class Snapshot:
    """One space at one moment, with the names that the engine does not need."""

    space: Space
    names: dict[uuid.UUID, str]
    portraits: dict[uuid.UUID, str | None]
    skills: dict[uuid.UUID, Skill]
    goals: dict[uuid.UUID, list[str]]  # Active goals of the person asking, by skill
    monday: date
    slots: dict[uuid.UUID, list[tuple[int, int, int, str]]]

    @property
    def hash(self) -> bytes:
        people = [
            (
                m.id.hex, sorted(m.teaches.items()), sorted(m.closed), sorted(m.learns.items()),
                sorted(m.goals), m.week, m.weekly_limit, m.sessions,
            )
            for m in self.space.members.values()
        ]  # fmt: skip
        related = sorted((a, sorted(b)) for a, b in self.space.related.items())
        return hashlib.sha256(repr((people, related)).encode()).digest()


def now() -> datetime:
    return clock.now()


def take_snapshot(session: Session, me: Membership, *, hide_full: bool = True) -> Snapshot:
    """Load the caller's space. Other people's goals are never read.

    The engine leaves out anyone whose next seven days are full. To search further ahead, use
    `hide_full=False`, which keeps them near the end, and check each week separately.
    """
    moment = now()
    today = moment.astimezone(ZoneInfo(me.space.time_zone)).date()
    monday = today - timedelta(days=today.weekday())
    stored = profiles.read_space(session, me.space_id)
    goals: dict[uuid.UUID, list[str]] = {}
    for goal in profiles.list_goals(session, me):
        if goal.status == "active":
            goals.setdefault(goal.skill_id, []).append(goal.text)

    people = accounts.active_members(session, me.space_id)
    ids = {id_ for id_, *_ in people}
    teaches: dict[uuid.UUID, dict[uuid.UUID, int]] = {id_: {} for id_ in ids}
    learns: dict[uuid.UUID, dict[uuid.UUID, tuple[int, int]]] = {id_: {} for id_ in ids}
    closed: dict[uuid.UUID, set[uuid.UUID]] = {id_: set() for id_ in ids}
    slots: dict[uuid.UUID, list[tuple[int, int, int, str]]] = {id_: [] for id_ in ids}
    for person, skill, direction, level, target, is_open in stored.member_skills:
        if person not in ids:
            continue  # They joined or left between two queries.
        if direction == "teach":
            teaches[person][skill] = level
            if not is_open:
                closed[person].add(skill)
        elif target is not None:
            learns[person][skill] = (level, target)
    for person, *slot in stored.free_time:
        if person in ids:
            slots[person].append(tuple(slot))  # type: ignore[arg-type]

    # A calendar week would ignore next week's sessions on a Friday, so look seven days ahead.
    teaching = sessions.teaching_counts(session, me.space_id, moment, moment + timedelta(days=7))
    members = [
        Member(
            id=id_,
            teaches=teaches[id_],
            closed=frozenset(closed[id_]),
            learns=learns[id_],
            goals=frozenset(goals) if id_ == me.id else frozenset(),
            week=make_week(slots[id_], monday),
            weekly_limit=limit,
            sessions=min(teaching.get(id_, 0), limit if hide_full else limit - 1),
        )
        for id_, _, _, limit in people
    ]
    links: dict[str, list[tuple[uuid.UUID, uuid.UUID]]] = {"related": [], "needed_first": []}
    for a, b, kind in stored.links:
        links[kind].append((a, b))
    return Snapshot(
        space=Space(members, links["related"], links["needed_first"]),
        names={id_: name for id_, name, _, _ in people},
        portraits={id_: portrait for id_, _, portrait, _ in people},
        skills=stored.skills,
        goals=goals,
        monday=monday,
        slots=slots,
    )


def _myself(snapshot: Snapshot, me: Membership) -> Member:
    if me.id not in snapshot.space.members:
        raise not_found()  # They left while this request was running.
    return snapshot.space.members[me.id]


def get_suggestions(
    session: Session, me: Membership, skill_id: uuid.UUID | None, limit: int
) -> tuple[Snapshot, Member, Answer]:
    snapshot = take_snapshot(session, me)
    if skill_id is not None and skill_id not in snapshot.skills:
        raise Problem(422, "unknown_skill", "Choose a skill from this space's list")
    myself = _myself(snapshot, me)
    answer = suggest(snapshot.space, myself, skill_id)
    _remember(session, me, snapshot.hash, answer.people[:limit])
    return snapshot, myself, answer


def _remember(
    session: Session, me: Membership, input_hash: bytes, shown: tuple[Suggestion, ...]
) -> None:
    """Keep the latest suggestion for each person and skill, unless nothing has changed."""
    r = Recommendation
    session.execute(delete(r).where(r.membership_id == me.id, r.created_at < func.now() - KEPT_FOR))
    known = {
        (row.suggested_id, row.wanted_skill_id): (row.rule_version, row.input_hash)
        for row in session.execute(
            select(r.suggested_id, r.wanted_skill_id, r.rule_version, r.input_hash).where(
                r.membership_id == me.id
            )
        )
    }
    new = [s for s in shown if known.get((s.member_id, s.wanted)) != (RULES, input_hash)]
    if not new:
        return
    # Holding these rows stops anyone leaving until this is saved, so nothing is written about
    # someone who has gone. A row that is busy is skipped, because this is not worth a wait.
    here = set(
        session.scalars(
            select(Membership.id)
            .where(Membership.id.in_([me.id, *(s.member_id for s in new)]))
            .where(Membership.status == "active")
            .with_for_update(read=True, skip_locked=True)
        )
    )
    rows = [
        {
            "id": uuid.uuid4(),
            "membership_id": me.id,
            "suggested_id": s.member_id,
            "wanted_skill_id": s.wanted,
            "taught_skill_id": s.taught,
            "reasons": [
                {"code": reason.code, **({"levels": reason.levels} if reason.levels else {})}
                for reason in (*s.reasons, *s.warnings)
            ],
            "rule_version": RULES,
            "input_hash": input_hash,
        }
        for s in sorted(new, key=lambda s: (s.member_id, s.wanted))
        if {me.id, s.member_id} <= here
    ]
    if rows:
        query = insert(r).values(rows)
        columns = ("taught_skill_id", "reasons", "rule_version", "input_hash")
        session.execute(
            query.on_conflict_do_update(
                index_elements=["membership_id", "suggested_id", "wanted_skill_id", "kind"],
                set_={c: query.excluded[c] for c in columns} | {"created_at": func.now()},
            )
        )


def forget(session: Session, membership_id: uuid.UUID) -> None:
    """Delete suggestions to and about someone who has left."""
    r = Recommendation
    session.execute(
        delete(r).where(or_(r.membership_id == membership_id, r.suggested_id == membership_id))
    )


def get_graph(
    session: Session, me: Membership, lens: Lens | Literal["completed"], limit: int
) -> tuple[Snapshot, View, list[Connection]]:
    snapshot = take_snapshot(session, me)
    myself = _myself(snapshot, me)
    found = sessions.session_connections(session, me) | asking.request_connections(session, me)
    found = {c for c in found if c.person_id in snapshot.names}
    if lens == "completed":
        found = {c for c in found if c.state == "completed"}
        view = _completed(snapshot, me, found, limit)
    else:
        view = around(snapshot.space, myself, lens, limit)
    shown = [c for c in found if c.person_id in view.people]
    shown.sort(key=lambda c: (c.person_id, c.skill_id, c.state, c.i_teach))
    return snapshot, view, shown


def _completed(snapshot: Snapshot, me: Membership, found: set[Connection], limit: int) -> View:
    """People still in the space with whom this person has completed a session."""
    people = sorted(
        {c.person_id for c in found}, key=lambda id_: (snapshot.names[id_].lower(), id_)
    )
    links = set()
    for c in found:
        if c.person_id in people[:limit]:
            teacher, learner = (me.id, c.person_id) if c.i_teach else (c.person_id, me.id)
            links |= {Link("teaches", teacher, c.skill_id), Link("learned", learner, c.skill_id)}
    skills = sorted({link.target for link in links})
    return View(tuple(people[:limit]), len(people), tuple(skills), tuple(sorted(links)))


def get_path(session: Session, me: Membership, to: uuid.UUID) -> tuple[Snapshot, list[Link] | None]:
    snapshot = take_snapshot(session, me)
    if to not in snapshot.names and to not in snapshot.skills:
        raise not_found()
    return snapshot, shortest_path(snapshot.space, _myself(snapshot, me).id, to)


def preview_skill(
    session: Session, me: Membership, skill_id: uuid.UUID, level: int
) -> tuple[Snapshot, WhatIf]:
    snapshot = take_snapshot(session, me)
    if skill_id not in snapshot.skills:
        raise Problem(422, "unknown_skill", "Choose a skill from this space's list")
    myself = _myself(snapshot, me)
    if level < myself.level(skill_id):
        raise Problem(422, "invalid_level", "Choose your current level or a higher one")
    return snapshot, what_if(snapshot.space, myself, skill_id, level)


def local_time(monday: date, minute: int, time_zone: str) -> datetime:
    """The moment, in someone's own time zone, of a minute in the engine's week."""
    start = datetime.combine(monday, time(), UTC) + timedelta(minutes=minute)
    return start.astimezone(ZoneInfo(time_zone))
