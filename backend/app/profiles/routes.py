import uuid
from dataclasses import asdict
from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.about import service as about
from app.about.schemas import AboutOut
from app.accounts import service as accounts
from app.accounts.models import Membership
from app.db import Db
from app.deps import require
from app.network import service as network
from app.permissions import Action
from app.profiles import schemas as s
from app.profiles import service
from app.profiles.models import Goal, MemberSkill, Skill
from app.schemas import Cursor, Limit, Page

router = APIRouter(prefix="/spaces/{space_id}")

Viewer = Annotated[Membership, Depends(require(Action.VIEW_SPACE))]
Me = Annotated[Membership, Depends(require(Action.EDIT_OWN_PROFILE))]
SkillManager = Annotated[Membership, Depends(require(Action.ADD_SKILL))]


# --- Skills -----------------------------------------------------------------------------


def _skill(skill: Skill) -> s.SkillOut:
    return s.SkillOut(id=skill.id, name=skill.name, area=skill.area, shared=skill.space_id is None)


def _my_skill(row: MemberSkill) -> s.MySkillOut:
    return s.MySkillOut(
        id=row.id,
        skill=_skill(row.skill),
        direction=row.direction,
        level=row.level,
        target_level=row.target_level,
        open_to_requests=row.open_to_requests,
        study_together=row.study_together,
    )


@router.get("/skills", tags=["skills"])
def list_skills(me: Viewer, db: Db, limit: Limit = 100, cursor: Cursor = None) -> Page[s.SkillOut]:
    """The shared list, together with skills added to this space."""
    skills, more = service.list_skills(db, me.space_id, limit, cursor)
    return Page(items=[_skill(skill) for skill in skills], next_cursor=more)


@router.post("/skills", status_code=201, tags=["skills"])
def add_skill(body: s.SkillIn, me: SkillManager, db: Db) -> s.SkillOut:
    return _skill(service.add_skill(db, me, name=body.name, area=body.area))


def _about(db: Session, member: Membership, *, partner: bool) -> AboutOut | None:
    if partner:
        # The time zone is always there, because the two have to agree on times.
        facts: about.Facts | None = network.facts_in_pair(db, member.user_id)
    else:
        facts = about.facts_of(db, [member.user_id]).get(member.user_id)
    if facts is None:
        return None
    spoken = [{"code": code, "comfort": comfort} for code, comfort in facts.languages.items()]
    return AboutOut.model_validate(
        {**asdict(facts), "languages": spoken, "time_zone": member.user.time_zone}
    )


@router.get("/member-skills", tags=["members"])
def list_skills_of_all(me: Viewer, db: Db) -> s.SkillsOfAllOut:
    """The skills of every member at once, without levels."""
    return s.SkillsOfAllOut(
        items=[
            s.SkillsOfOneOut(
                id=member_id,
                skills=[s.HeldName(skill=_skill(r.skill), direction=r.direction) for r in rows],
            )
            for member_id, rows in service.skills_of_all(db, me.space_id).items()
        ]
    )


@router.get("/members/{membership_id}", tags=["members"])
def get_member(membership_id: uuid.UUID, me: Viewer, db: Db) -> s.MemberProfileOut:
    """One person and the skills they offer or want. Never their goals or free time."""
    in_pair = me.space.kind == "pair"  # Read first: looking up oneself unloads the space
    member = accounts.get_member(db, me.space_id, membership_id)
    # As if they hid everything and took no requests, so that nothing contradicts a refusal
    apart = member.user_id in network.hidden_from(db, me.user_id, "community")
    closed = {"open_to_requests": False, "study_together": False} if apart else {}
    return s.MemberProfileOut(
        id=member.id,
        display_name=member.user.display_name,
        portrait=member.user.portrait,
        role=member.role,
        skills=[
            s.MemberSkillOut(**{**_my_skill(row).model_dump(exclude={"id"}), **closed})
            for row in service.list_member_skills(db, member.id)
        ],
        about=None if apart else _about(db, member, partner=in_pair and member.id != me.id),
    )


@router.get("/me/skills", tags=["profile"])
def list_my_skills(me: Me, db: Db) -> s.MySkillsOut:
    return s.MySkillsOut(items=[_my_skill(r) for r in service.list_member_skills(db, me.id)])


@router.post("/me/skills", status_code=201, tags=["profile"])
def add_my_skill(body: s.MySkillIn, me: Me, db: Db) -> s.MySkillOut:
    return _my_skill(service.add_my_skill(db, me, **body.model_dump()))


@router.patch("/me/skills/{id}", tags=["profile"])
def update_my_skill(id: uuid.UUID, body: s.MySkillPatch, me: Me, db: Db) -> s.MySkillOut:
    return _my_skill(service.update_my_skill(db, me, id, body.model_dump(exclude_none=True)))


@router.delete("/me/skills/{id}", status_code=204, tags=["profile"])
def remove_my_skill(id: uuid.UUID, me: Me, db: Db) -> None:
    service.remove_my_skill(db, me, id)


# --- Goals ------------------------------------------------------------------------------


def _goal(goal: Goal) -> s.GoalOut:
    return s.GoalOut(
        id=goal.id,
        text=goal.text,
        skill=_skill(goal.skill),
        target_date=goal.target_date,
        status=goal.status,
    )


@router.get("/me/goals", tags=["profile"])
def list_goals(me: Me, db: Db) -> s.GoalsOut:
    return s.GoalsOut(items=[_goal(goal) for goal in service.list_goals(db, me)])


@router.post("/me/goals", status_code=201, tags=["profile"])
def add_goal(body: s.GoalIn, me: Me, db: Db) -> s.GoalOut:
    return _goal(service.add_goal(db, me, **body.model_dump()))


@router.patch("/me/goals/{id}", tags=["profile"])
def update_goal(id: uuid.UUID, body: s.GoalPatch, me: Me, db: Db) -> s.GoalOut:
    changes = body.model_dump(exclude_none=True)
    if "target_date" in body.model_fields_set:
        changes["target_date"] = body.target_date
    return _goal(service.update_goal(db, me, id, changes))


@router.delete("/me/goals/{id}", status_code=204, tags=["profile"])
def remove_goal(id: uuid.UUID, me: Me, db: Db) -> None:
    service.remove_goal(db, me, id)


# --- Free time --------------------------------------------------------------------------


def _clock(minute: int) -> str:
    return f"{minute // 60:02}:{minute % 60:02}"


def _minute(clock: str) -> int:
    hours, minutes = clock.split(":")
    return int(hours) * 60 + int(minutes)


@router.get("/me/availability", tags=["profile"])
def get_availability(me: Me, db: Db) -> s.AvailabilityBody:
    rows = service.list_availability(db, me)
    return s.AvailabilityBody(
        time_zone=rows[0].time_zone if rows else me.user.time_zone,
        slots=[
            s.Slot(weekday=r.weekday, start=_clock(r.start_minute), end=_clock(r.end_minute))
            for r in rows
        ],
    )


@router.put("/me/availability", tags=["profile"])
def replace_availability(body: s.AvailabilityBody, me: Me, db: Db) -> s.AvailabilityBody:
    """Replace the whole week. An empty list clears it."""
    slots = [(slot.weekday, _minute(slot.start), _minute(slot.end)) for slot in body.slots]
    service.replace_availability(db, me, body.time_zone, slots)
    return get_availability(me, db)
