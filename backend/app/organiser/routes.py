"""Summaries for organisers. Counts only, never names or anything private."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends
from pydantic import Field

from app.accounts.models import Membership
from app.db import Db
from app.deps import require
from app.discovery.service import take_snapshot
from app.permissions import Action
from app.profiles import service as profiles
from app.schemas import Output
from app.sessions.asking import count_unanswered
from engine.graph import skill_counts

router = APIRouter(prefix="/spaces/{space_id}/organiser", tags=["organiser"])

GapViewer = Annotated[Membership, Depends(require(Action.VIEW_GAPS))]


class SkillCountOut(Output):
    skill_id: uuid.UUID
    name: str
    wanted: int = Field(description="People learning it")
    offered: int = Field(description="People teaching it who are open to requests")
    without_match: int = Field(
        description="Learners for whom nobody open to requests is at a higher level"
    )


class SkillCountsOut(Output):
    items: list[SkillCountOut]


@router.get("/gaps")
def get_gaps(me: GapViewer, db: Db) -> SkillCountsOut:
    """Skills wanted against offered, with the largest shortages first."""
    snapshot = take_snapshot(db, me, everyone=True)
    items = [
        SkillCountOut(
            skill_id=c.skill,
            name=snapshot.skills[c.skill].name,
            wanted=c.wanted,
            offered=c.offered,
            without_match=c.without_match,
        )
        for c in skill_counts(snapshot.space)
    ]
    items.sort(key=lambda i: (-i.without_match, -i.wanted, i.name.lower(), i.skill_id))
    return SkillCountsOut(items=items)


class UnansweredOut(Output):
    skill_id: uuid.UUID
    name: str
    waiting: int = Field(description="Requests that nobody has answered yet")
    expired: int = Field(description="Requests that expired without an answer in 30 days")


class UnansweredListOut(Output):
    items: list[UnansweredOut]


@router.get("/unanswered")
def get_unanswered(me: GapViewer, db: Db) -> UnansweredListOut:
    """Requests without an answer, counted by skill. Not who sent them, or what they say."""
    items = [
        UnansweredOut(
            skill_id=skill_id,
            name=profiles.get_skill(db, me.space_id, skill_id).name,
            waiting=waiting,
            expired=expired,
        )
        for skill_id, waiting, expired in count_unanswered(db, me.space_id)
    ]
    items.sort(key=lambda i: (-i.expired, -i.waiting, i.name.lower(), i.skill_id))
    return UnansweredListOut(items=items)
