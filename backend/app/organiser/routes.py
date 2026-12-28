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
from app.schemas import Output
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
    snapshot = take_snapshot(db, me)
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
