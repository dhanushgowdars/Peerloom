"""Checked learning links, shared paths, and what people save or finish."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query

from app.accounts.models import Membership
from app.db import Db
from app.deps import CurrentUser, require
from app.permissions import Action
from app.resources import schemas as s
from app.resources import service
from app.retry import RetryingRoute
from app.schemas import SkillRef

router = APIRouter(tags=["resources"], route_class=RetryingRoute)

Reader = Annotated[Membership, Depends(require(Action.READ_PRIVATE))]
Party = Annotated[Membership, Depends(require(Action.ANSWER))]
ATTACHED = "/spaces/{space_id}/sessions/{session_id}/resources"


def _resource(shown: service.Shown) -> s.ResourceOut:
    row = shown.resource
    return s.ResourceOut.model_validate(
        {
            "id": row.id,
            "title": row.title,
            "publisher": row.publisher,
            "url": row.url,
            "kind": row.kind,
            "skill": SkillRef(id=row.skill.id, name=row.skill.name),
            "level_from": row.level_from,
            "level_to": row.level_to,
            "language": row.language,
            "checked_on": row.checked_on,
            "saved": shown.saved,
            "finished": shown.finished,
        }
    )


@router.get("/resources")
def list_resources(
    user: CurrentUser,
    db: Db,
    skill_id: uuid.UUID | None = None,
    level: Annotated[int | None, Query(ge=0, le=3)] = None,
    language: Annotated[str | None, Query(max_length=10)] = None,
    saved: bool = False,
) -> s.ResourceListOut:
    """Checked links. With `skill_id`, also a web search for when none of them suits."""
    found, url = service.find(
        db, user.id, skill_id=skill_id, level=level, language=language, saved=saved
    )
    return s.ResourceListOut(items=[_resource(r) for r in found], search_url=url)


@router.put("/resources/{resource_id}/mark")
def mark_resource(
    resource_id: uuid.UUID, body: s.MarkIn, user: CurrentUser, db: Db
) -> s.ResourceOut:
    return _resource(service.mark(db, user.id, user.time_zone, resource_id, **body.model_dump()))


@router.get("/paths")
def list_paths(user: CurrentUser, db: Db) -> s.PathsOut:
    return s.PathsOut(
        items=[
            s.LearningPathOut(
                path=p.path,
                title=p.title,
                skill=SkillRef(id=p.skill.id, name=p.skill.name),
                steps=[
                    s.PathStepOut(
                        position=step.position,
                        title=step.title,
                        do_together=step.do_together,
                        resource=_resource(step.resource),
                    )
                    for step in p.steps
                ],
            )
            for p in service.list_paths(db, user.id)
        ]
    )


@router.get(ATTACHED)
def get_session_resources(session_id: uuid.UUID, me: Reader, db: Db) -> s.ResourcesOut:
    found = service.session_resources(db, me, session_id)
    return s.ResourcesOut(items=[_resource(r) for r in found])


@router.put(ATTACHED)
def set_session_resources(
    session_id: uuid.UUID, body: s.SessionResourcesIn, me: Party, db: Db
) -> s.ResourcesOut:
    found = service.set_session_resources(db, me, session_id, body.resource_ids)
    return s.ResourcesOut(items=[_resource(r) for r in found])
