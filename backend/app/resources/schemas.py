import uuid
from datetime import date
from typing import Annotated, Literal

from pydantic import Field

from app.schemas import Input, Output, SkillRef

ResourceKind = Literal["video", "playlist", "course", "article", "reference", "exercises"]


class ResourceOut(Output):
    id: uuid.UUID
    title: str
    publisher: str
    url: str
    kind: ResourceKind
    skill: SkillRef
    level_from: int
    level_to: int
    language: str
    checked_on: date
    saved: bool
    finished: bool = Field(description="Only what the person said")


class ResourceListOut(Output):
    items: list[ResourceOut]
    search_url: str | None = Field(description="A web search. Nobody reviewed what it finds.")


class ResourcesOut(Output):
    items: list[ResourceOut]


class MarkIn(Input):
    saved: bool
    finished: bool


class PathStepOut(Output):
    position: int
    title: str
    do_together: str
    resource: ResourceOut


class LearningPathOut(Output):
    path: str
    title: str
    skill: SkillRef
    steps: list[PathStepOut]


class PathsOut(Output):
    items: list[LearningPathOut]


class SessionResourcesIn(Input):
    resource_ids: Annotated[list[uuid.UUID], Field(max_length=10)]
