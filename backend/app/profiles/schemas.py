import uuid
from datetime import date
from typing import Annotated, Self

from pydantic import Field, StringConstraints, model_validator

from app.about.schemas import AboutOut
from app.permissions import Role
from app.profiles.models import Direction, GoalStatus
from app.schemas import Input, Name, Output, Text, TimeZone


class SkillIn(Input):
    name: Name
    area: Name


class SkillOut(Output):
    id: uuid.UUID
    name: str
    area: str
    shared: bool = Field(description="In the shared list, rather than added to this space")


Level = Annotated[int, Field(ge=0, le=3, description="0 new, 1 basics, 2 working, 3 advanced")]


class MySkillIn(Input):
    skill_id: uuid.UUID
    direction: Direction
    level: Level
    target_level: Level | None = Field(None, description="Needed when learning")
    open_to_requests: bool = True
    study_together: bool = Field(
        False, description="Also learn it with someone at about your level. Only when learning."
    )


class MySkillPatch(Input):
    level: Level | None = None
    target_level: Level | None = None
    open_to_requests: bool | None = None
    study_together: bool | None = None


class MySkillOut(Output):
    id: uuid.UUID
    skill: SkillOut
    direction: Direction
    level: int = Field(description="Self-reported")
    target_level: int | None
    open_to_requests: bool
    study_together: bool


class MySkillsOut(Output):
    items: list[MySkillOut]


class HeldName(Output):
    skill: SkillOut
    direction: Direction


class SkillsOfOneOut(Output):
    id: uuid.UUID = Field(description="The membership")
    skills: list[HeldName]


class SkillsOfAllOut(Output):
    items: list[SkillsOfOneOut] = Field(description="Only members who listed a skill")


class MemberSkillOut(Output):
    skill: SkillOut
    direction: Direction
    level: int = Field(description="Self-reported")
    target_level: int | None
    open_to_requests: bool
    study_together: bool


class MemberProfileOut(Output):
    """What members may see about each other. Goals and free time are private."""

    id: uuid.UUID
    display_name: str
    portrait: str | None
    role: Role
    skills: list[MemberSkillOut]
    about: AboutOut | None = Field(description="Null when they hide it or entered nothing")


class GoalIn(Input):
    text: Text
    skill_id: uuid.UUID
    target_date: date | None = None


class GoalPatch(Input):
    text: Text | None = None
    skill_id: uuid.UUID | None = None
    target_date: date | None = Field(None, description="Send null to clear it")
    status: GoalStatus | None = None


class GoalOut(Output):
    id: uuid.UUID
    text: str
    skill: SkillOut
    target_date: date | None
    status: GoalStatus


class GoalsOut(Output):
    items: list[GoalOut]


Clock = Annotated[
    str, StringConstraints(pattern=r"^(([01]\d|2[0-3]):[0-5]\d|24:00)$"), Field(examples=["18:30"])
]


class Slot(Input):
    weekday: Annotated[int, Field(ge=0, le=6, description="Monday is 0")]
    start: Clock
    end: Clock = Field(description="24:00 means the end of the day")

    @model_validator(mode="after")
    def end_after_start(self) -> Self:
        if self.end <= self.start:
            raise ValueError("The end must be after the start. Split a night across two days.")
        return self


class AvailabilityBody(Input):
    time_zone: TimeZone
    slots: Annotated[list[Slot], Field(max_length=70)]
