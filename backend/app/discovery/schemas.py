import uuid
from typing import Annotated, Literal

from pydantic import Field

from app.schemas import Input, Output
from engine.graph import Lens, LinkKind

ReasonCode = Literal[
    "teaches_skill",
    "related_skill",
    "level_above",
    "serves_goal",
    "shared_time",
    "can_swap",
    "no_shared_time",
]


Hint = Literal["add_skills_to_learn", "add_free_time"]


class PersonRef(Output):
    id: uuid.UUID
    display_name: str


class SkillRef(Output):
    id: uuid.UUID
    name: str


class SharedTime(Output):
    """A time each week when both people are free, in the time zone of the person asking."""

    weekday: int = Field(description="Monday is 0")
    start: str = Field(examples=["18:30"])
    end: str = Field(description="On the next day if it is not after the start")
    minutes: int


class ReasonOut(Output):
    code: ReasonCode
    skills: list[SkillRef] = Field([])
    levels: int | None = Field(None, description="How many levels above you. Self-reported.")
    goals: list[str] = Field([], description="Your own goals")
    times: list[SharedTime] = Field([], description="The first three")


class SuggestionOut(Output):
    person: PersonRef
    wanted: SkillRef
    taught: SkillRef
    related: bool = Field(description="They teach a related skill, not the one that is wanted")
    reasons: list[ReasonOut]
    warnings: list[ReasonOut]


class GapOut(Output):
    """Nobody can be suggested for exactly this skill. The last three add up to `teachers`."""

    skill: SkillRef
    teachers: int
    closed: int = Field(description="Not open to requests")
    not_above: int = Field(description="Not at a higher level than you")
    full: int = Field(description="Already have a full week")


class SuggestionsOut(Output):
    """People in order, best first. The order is not a score and there is no percentage."""

    items: list[SuggestionOut]
    total: int
    gaps: list[GapOut]
    hints: list[Hint]
    time_zone: str
    rule_version: str


class LinkOut(Output):
    kind: LinkKind
    source: uuid.UUID
    target: uuid.UUID


class GraphOut(Output):
    me: PersonRef
    lens: Lens
    people: list[PersonRef]
    people_total: int = Field(description="Including people left out by the limit")
    skills: list[SkillRef]
    links: list[LinkOut]


class PathOut(Output):
    """The shortest connection. `nodes` runs from you to the person or skill."""

    connected: bool
    nodes: list[PersonRef | SkillRef]
    links: list[LinkOut]


class WhatIfIn(Input):
    skill_id: uuid.UUID
    level: Annotated[int, Field(ge=1, le=3, description="The level you would reach")]


class WhatIfOut(Output):
    """What would change if you reached this level and were open to teaching it."""

    skill: SkillRef
    level: int
    can_help: list[PersonRef] = Field(description="New people you could help with this skill")
    new_swaps: list[PersonRef]
    ended_swaps: list[PersonRef]
