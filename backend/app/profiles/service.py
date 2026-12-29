"""Skills, goals and free time. Everything here belongs to one membership."""

import uuid
from dataclasses import dataclass
from datetime import date, datetime
from typing import Any

from sqlalchemy import delete, func, or_, select, tuple_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, contains_eager, joinedload

from app.accounts.models import Membership
from app.accounts.service import apply_changes, lock_space
from app.errors import Problem, is_conflict_of, not_found
from app.events.service import record
from app.profiles.models import Availability, Goal, MemberSkill, Skill, SkillLink
from app.schemas import decode_cursor, encode_cursor

MAX_GOALS = 50
MAX_SPACE_SKILLS = 200


def _record(session: Session, me: Membership, type_: str, subject_id: uuid.UUID) -> None:
    record(session, type_, actor_id=me.user_id, subject_id=subject_id, space_id=me.space_id)


# --- Skills -----------------------------------------------------------------------------


def list_skills(
    session: Session, space_id: uuid.UUID, limit: int, cursor: str | None
) -> tuple[list[Skill], str | None]:
    name = func.lower(Skill.name)
    query = (
        select(Skill, name)
        .where(or_(Skill.space_id.is_(None), Skill.space_id == space_id))
        .order_by(name, Skill.id)
        .limit(limit + 1)
    )
    if cursor:
        query = query.where(tuple_(name, Skill.id) > tuple_(*decode_cursor(cursor)))
    rows = session.execute(query).all()
    more = encode_cursor(rows[limit - 1][1], rows[limit - 1][0].id) if len(rows) > limit else None
    return [row[0] for row in rows[:limit]], more


def get_skill(session: Session, space_id: uuid.UUID, skill_id: uuid.UUID) -> Skill:
    """Find a skill this space may use. Another space's skill does not exist here."""
    skill = session.scalar(
        select(Skill)
        .where(Skill.id == skill_id)
        .where(or_(Skill.space_id.is_(None), Skill.space_id == space_id))
    )
    if skill is None:
        raise Problem(422, "unknown_skill", "Choose a skill from this space's list")
    return skill


def add_skill(session: Session, me: Membership, *, name: str, area: str) -> Skill:
    lock_space(session, me.space_id)
    taken = session.scalar(
        select(Skill.id)
        .where(func.lower(Skill.name) == func.lower(name))
        .where(or_(Skill.space_id.is_(None), Skill.space_id == me.space_id))
    )
    if taken:
        raise Problem(409, "skill_exists", "This skill is already on the list")
    count = session.scalar(
        select(func.count()).select_from(Skill).where(Skill.space_id == me.space_id)
    )
    if (count or 0) >= MAX_SPACE_SKILLS:
        raise Problem(409, "too_many_skills", "This space has reached its limit of added skills")
    skill = Skill(space_id=me.space_id, name=name, area=area)
    session.add(skill)
    session.flush()
    _record(session, me, "skill.added", skill.id)
    return skill


def list_member_skills(session: Session, membership_id: uuid.UUID) -> list[MemberSkill]:
    return list(
        session.scalars(
            select(MemberSkill)
            .join(MemberSkill.skill)
            .where(MemberSkill.membership_id == membership_id)
            .options(joinedload(MemberSkill.skill))
            .order_by(MemberSkill.direction.desc(), func.lower(Skill.name), MemberSkill.id)
        )
    )


def skills_of_all(session: Session, space_id: uuid.UUID) -> dict[uuid.UUID, list[MemberSkill]]:
    """What every active member listed, for the list of members and its search."""
    found: dict[uuid.UUID, list[MemberSkill]] = {}
    for row in session.scalars(
        select(MemberSkill)
        .join(MemberSkill.skill)
        .join(Membership, Membership.id == MemberSkill.membership_id)
        .where(Membership.space_id == space_id, Membership.status == "active")
        .options(contains_eager(MemberSkill.skill))
        .order_by(func.lower(Skill.name), MemberSkill.id)
    ):
        found.setdefault(row.membership_id, []).append(row)
    return found


def _check_levels(direction: str, level: int, target_level: int | None) -> None:
    if direction == "teach":
        if level < 1:
            raise Problem(422, "invalid_level", "Teaching needs a level of at least 1")
        if target_level is not None:
            raise Problem(422, "invalid_level", "A target level is only for learning")
    elif target_level is None or target_level <= level:
        raise Problem(422, "invalid_level", "Choose a target above your current level")


def _check_together(direction: str, study_together: bool) -> None:
    if study_together and direction == "teach":
        raise Problem(422, "invalid_level", "Learn together only what you are learning")


def add_my_skill(session: Session, me: Membership, **values: Any) -> MemberSkill:
    _check_levels(values["direction"], values["level"], values["target_level"])
    _check_together(values["direction"], values.get("study_together", False))
    skill = get_skill(session, me.space_id, values.pop("skill_id"))
    row = MemberSkill(membership_id=me.id, skill=skill, **values)
    session.add(row)
    try:
        session.flush()
    except IntegrityError as error:
        if is_conflict_of(error, "uq_member_skills_membership_id_skill_id_direction"):
            raise Problem(409, "skill_exists", "This skill is already in your profile") from error
        raise
    _record(session, me, "member_skill.added", row.id)
    return row


def teaches_openly(session: Session, membership_id: uuid.UUID, skill_id: uuid.UUID) -> bool:
    query = select(MemberSkill.id).where(
        MemberSkill.membership_id == membership_id,
        MemberSkill.skill_id == skill_id,
        MemberSkill.direction == "teach",
        MemberSkill.open_to_requests,
    )
    return session.scalar(query) is not None


def both_learn(
    session: Session, ids: set[uuid.UUID], skill_id: uuid.UUID, *, agreed: bool = True
) -> bool:
    """Whether all these people learn a skill and, if `agreed`, said that they would together."""
    query = select(func.count()).select_from(MemberSkill)
    query = query.where(MemberSkill.membership_id.in_(ids), MemberSkill.skill_id == skill_id)
    query = query.where(MemberSkill.direction == "learn")
    if agreed:
        query = query.where(MemberSkill.study_together)
    return session.scalar(query) == len(ids)


def raise_level(session: Session, me: Membership, skill_id: uuid.UUID, level: int) -> None:
    """Record a level that someone says they reached in a session. It never goes down.

    Reaching the target ends the wish to learn. The level is kept as something they could
    teach, but closed to requests until they choose to open it.
    """
    rows = {
        row.direction: row
        for row in session.scalars(
            select(MemberSkill)
            .where(MemberSkill.membership_id == me.id, MemberSkill.skill_id == skill_id)
            .with_for_update()
        )
    }
    if not rows or level <= max(row.level for row in rows.values()):
        return
    learn, teach = rows.get("learn"), rows.get("teach")
    if teach:
        teach.level = level
        _record(session, me, "member_skill.updated", teach.id)
    if learn and learn.target_level is not None and level < learn.target_level:
        learn.level = level
        _record(session, me, "member_skill.updated", learn.id)
    elif learn:
        session.delete(learn)
        _record(session, me, "member_skill.removed", learn.id)
        if not teach:
            row = MemberSkill(
                membership_id=me.id,
                skill_id=skill_id,
                direction="teach",
                level=level,
                open_to_requests=False,
            )
            session.add(row)
            session.flush()
            _record(session, me, "member_skill.added", row.id)


def _get_mine[T: (MemberSkill, Goal)](
    session: Session, model: type[T], me: Membership, id_: uuid.UUID
) -> T:
    """Find the member's own row and lock it. Anyone else's looks as if it did not exist."""
    row = session.scalar(
        select(model)
        .where(model.id == id_, model.membership_id == me.id)
        .options(joinedload(model.skill))
        .with_for_update(of=model)
    )
    if row is None:
        raise not_found()
    return row


def update_my_skill(
    session: Session, me: Membership, id_: uuid.UUID, changes: dict[str, Any]
) -> MemberSkill:
    row = _get_mine(session, MemberSkill, me, id_)
    _check_levels(
        row.direction,
        changes.get("level", row.level),
        changes.get("target_level", row.target_level),
    )
    _check_together(row.direction, changes.get("study_together", row.study_together))
    if apply_changes(row, changes):
        _record(session, me, "member_skill.updated", row.id)
    return row


def remove_my_skill(session: Session, me: Membership, id_: uuid.UUID) -> None:
    session.delete(_get_mine(session, MemberSkill, me, id_))
    _record(session, me, "member_skill.removed", id_)


# --- Goals ------------------------------------------------------------------------------


def list_goals(session: Session, me: Membership) -> list[Goal]:
    return list(
        session.scalars(
            select(Goal)
            .where(Goal.membership_id == me.id)
            .options(joinedload(Goal.skill))
            .order_by(Goal.created_at, Goal.id)
        )
    )


def add_goal(
    session: Session, me: Membership, *, text: str, skill_id: uuid.UUID, target_date: date | None
) -> Goal:
    skill = get_skill(session, me.space_id, skill_id)
    if len(list_goals(session, me)) >= MAX_GOALS:
        raise Problem(409, "too_many_goals", "Remove a goal before adding another")
    goal = Goal(
        membership_id=me.id, skill=skill, text=text, target_date=target_date, status="active"
    )
    session.add(goal)
    session.flush()
    _record(session, me, "goal.added", goal.id)
    return goal


def update_goal(session: Session, me: Membership, id_: uuid.UUID, changes: dict[str, Any]) -> Goal:
    goal = _get_mine(session, Goal, me, id_)
    if "skill_id" in changes:
        changes = {**changes, "skill": get_skill(session, me.space_id, changes["skill_id"])}
        del changes["skill_id"]
    if apply_changes(goal, changes):
        _record(session, me, "goal.updated", goal.id)
    return goal


def remove_goal(session: Session, me: Membership, id_: uuid.UUID) -> None:
    session.delete(_get_mine(session, Goal, me, id_))
    _record(session, me, "goal.removed", id_)


# --- Free time --------------------------------------------------------------------------


def list_availability(session: Session, me: Membership) -> list[Availability]:
    return list(
        session.scalars(
            select(Availability)
            .where(Availability.membership_id == me.id)
            .order_by(Availability.weekday, Availability.start_minute)
        )
    )


def replace_availability(
    session: Session, me: Membership, time_zone: str, slots: list[tuple[int, int, int]]
) -> None:
    """Replace the whole week, so that it always uses one time zone."""
    session.execute(delete(Availability).where(Availability.membership_id == me.id))
    session.add_all(
        Availability(
            membership_id=me.id,
            weekday=weekday,
            start_minute=start,
            end_minute=end,
            time_zone=time_zone,
        )
        for weekday, start, end in slots
    )
    try:
        session.flush()
    except IntegrityError as error:
        if is_conflict_of(error, "ex_availability_no_overlap"):
            raise Problem(422, "overlapping_times", "Some of these times overlap") from error
        raise
    _record(session, me, "availability.replaced", me.id)


def delete_profile(session: Session, membership_id: uuid.UUID) -> None:
    """Delete what a person told a space, once they are no longer in it."""
    for model in (MemberSkill, Goal, Availability):
        session.execute(delete(model).where(model.membership_id == membership_id))


# --- The whole space, for discovery -----------------------------------------------------


@dataclass(frozen=True)
class SpaceProfiles:
    """What the engine needs. Free time is private, so only shared hours may leave the server."""

    skills: dict[uuid.UUID, Skill]
    member_skills: list[tuple[uuid.UUID, uuid.UUID, str, int, int | None, bool]]
    free_time: list[tuple[uuid.UUID, int, int, int, str]]
    links: list[tuple[uuid.UUID, uuid.UUID, str]]
    together: list[tuple[uuid.UUID, uuid.UUID]]  # Who would learn which skill with someone


def read_space(session: Session, space_id: uuid.UUID) -> SpaceProfiles:
    """Everything listed by active members, except goals."""
    active = select(Membership.id).where(
        Membership.space_id == space_id, Membership.status == "active"
    )
    skills = {
        skill.id: skill
        for skill in session.scalars(
            select(Skill).where(or_(Skill.space_id.is_(None), Skill.space_id == space_id))
        )
    }
    ms, free = MemberSkill, Availability
    member_skills = session.execute(
        select(
            ms.membership_id, ms.skill_id, ms.direction, ms.level, ms.target_level,
            ms.open_to_requests, ms.study_together,
        ).where(ms.membership_id.in_(active))
    ).all()  # fmt: skip
    free_time = session.execute(
        select(
            free.membership_id, free.weekday, free.start_minute, free.end_minute, free.time_zone
        ).where(free.membership_id.in_(active))
    )
    links = session.execute(select(SkillLink.skill_a_id, SkillLink.skill_b_id, SkillLink.kind))
    return SpaceProfiles(
        skills=skills,
        # A skill added between two of these queries is left for the next request.
        member_skills=[row[:6] for row in member_skills if row[1] in skills],
        free_time=list(free_time),
        links=[row for row in links if row[0] in skills and row[1] in skills],
        together=[(row[0], row[1]) for row in member_skills if row[6]],
    )


# --- For activity (read only) -----------------------------------------------------------


@dataclass(frozen=True)
class GoalFacts:
    membership_id: uuid.UUID
    skill_id: uuid.UUID
    status: str
    created_at: datetime


def goal_facts(session: Session, id_: uuid.UUID) -> GoalFacts:
    row = session.get_one(Goal, id_)
    return GoalFacts(row.membership_id, row.skill_id, row.status, row.created_at)


def has_skill_and_time(session: Session, membership_ids: list[uuid.UUID]) -> bool:
    """Whether one of these memberships has both a skill and some free time."""
    skills = select(MemberSkill.id).where(MemberSkill.membership_id == Availability.membership_id)
    query = select(Availability.id).where(
        Availability.membership_id.in_(membership_ids), skills.exists()
    )
    return session.scalar(query.limit(1)) is not None
