import uuid
from datetime import datetime
from importlib import import_module
from importlib.util import find_spec
from typing import Annotated, Any, Literal, Self

from pydantic import Field, StringConstraints, model_validator

from app.accounts.schemas import SignedInOut
from app.profiles.models import Direction
from app.profiles.schemas import Level, Slot
from app.schemas import Input, Name, Output, PersonRef, SkillRef, Text, TimeZone

ScenarioCode = Literal["beginner", "mentor", "exchange", "two_beginners", "international", "helper"]
Code = Annotated[str, StringConstraints(pattern=r"^[a-z][a-z0-9_]{1,39}$")]
LanguageCode = Annotated[str, StringConstraints(pattern=r"^[a-z]{2}$")]
CountryCode = Annotated[str, StringConstraints(pattern=r"^[A-Z]{2}$")]
Portrait = Annotated[str, StringConstraints(pattern=r"^peeps-(0[1-9]|1\d|2[0-4])$")]
Variant = Annotated[int, Field(ge=0, le=9999)]


class ScenarioOut(Output):
    code: ScenarioCode
    title: str
    summary: str


class ScenariosOut(Output):
    available: bool = Field(description="Whether this service takes guests")
    items: list[ScenarioOut]


class SpokenIn(Input):
    code: LanguageCode
    comfort: Literal["conversational", "comfortable", "fluent"]


class GuestAbout(Input):
    institution_name: Name | None = None
    department: Code | None = None
    semester: Annotated[int, Field(ge=1, le=12)] | None = None
    country_code: CountryCode | None = None
    city: Name | None = None
    languages: Annotated[list[SpokenIn], Field(default_factory=list, max_length=8)]
    resource_language: LanguageCode | None = None
    interests: Annotated[list[Code], Field(default_factory=list, max_length=10)]
    study_styles: Annotated[list[Code], Field(default_factory=list, max_length=5)]
    meeting_preference: Literal["online", "in_person"] | None = None
    only_shared_language: bool = False
    show_in_communities: bool = True

    @model_validator(mode="after")
    def on_the_lists(self) -> Self:
        """The rules of app/about. Without them, a wrong code would break the guest's pages."""
        if find_spec("app.about.schemas"):  # Until both are merged
            rules: Any = import_module("app.about.schemas")
            rules.LearnerProfileIn(**self.model_dump(exclude={"institution_name"}))
        return self


class GuestSkill(Input):
    skill: SkillRef
    direction: Direction
    level: Level
    target_level: Level | None = None
    study_together: bool = False


class GuestGoal(Input):
    text: Text
    skill: SkillRef


class GuestProfile(Input):
    """A guest's profile. It is filled in already, and everything in it can be changed."""

    scenario: ScenarioCode
    variant: Variant = 0
    name: Name
    portrait: Portrait | None = None
    time_zone: TimeZone
    about: GuestAbout
    skills: Annotated[list[GuestSkill], Field(max_length=20)]
    goals: Annotated[list[GuestGoal], Field(max_length=10)]
    week: Annotated[list[Slot], Field(max_length=70)]

    def skill_refs(self) -> list[SkillRef]:
        return [*(item.skill for item in self.skills), *(goal.skill for goal in self.goals)]


class GuestEntered(SignedInOut):
    space_id: uuid.UUID
    partner: PersonRef | None = Field(
        description="Who the scenario is about. The id is a membership, or in `international`"
        " a public id."
    )


class Guest(Output):
    scenario: ScenarioCode
    space_id: uuid.UUID
    expires_at: datetime = Field(description="Later whenever the guest does something, up to 8 h")


class AnswerIn(Input):
    what: Literal["request", "swap", "contact", "session"]
    id: uuid.UUID
