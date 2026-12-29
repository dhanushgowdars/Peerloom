import uuid
from collections.abc import Callable, Collection
from typing import Annotated, Any, Literal

from pydantic import AfterValidator, Field

from app.about import lists
from app.schemas import Input, Name, Output, Text

Comfort = Literal["conversational", "comfortable", "fluent"]
MeetingPreference = Literal["online", "in_person"]


class Named(Output):
    code: str
    name: str


class ListsOut(Output):
    """The choices for a profile. They are the same for everyone."""

    departments: list[Named]
    languages: list[Named] = Field(description="ISO 639-1")
    countries: list[Named] = Field(description="ISO 3166-1 alpha-2")
    interests: list[Named]
    study_styles: list[Named]
    portraits: list[str]
    usual_times: list[Named] = Field(
        description="Morning 6 to 12, afternoon 12 to 17, evening 17 to 22, night 22 to 24"
    )


def _one_of(choices: Collection[str]) -> Any:
    def check(value: str) -> str:
        if value not in choices:
            raise ValueError("Choose one from the list")
        return value

    return AfterValidator(check)


def _different[T](key: Callable[[T], object]) -> Any:
    def check(values: list[T]) -> list[T]:
        if len({key(value) for value in values}) < len(values):
            raise ValueError("Choose each one only once")
        return values

    return AfterValidator(check)


Country = Annotated[str, _one_of(lists.COUNTRIES)]
Language = Annotated[str, _one_of(lists.LANGUAGES)]
LongName = Annotated[Text, Field(min_length=3, max_length=160)]


class Spoken(Input):
    code: Language
    comfort: Comfort


class InstitutionIn(Input):
    name: LongName
    city: Name | None = None
    country_code: Country


class InstitutionOut(Output):
    """People choose or add these themselves. Nobody checks who studies there."""

    id: uuid.UUID
    name: str
    city: str | None
    country_code: str


class InstitutionsOut(Output):
    items: list[InstitutionOut]


class _Choices(Input):
    department: Annotated[str, _one_of(lists.DEPARTMENTS)] | None = None
    semester: Annotated[int, Field(ge=1, le=12)] | None = None
    country_code: Country | None = None
    city: Name | None = None
    languages: Annotated[list[Spoken], Field(max_length=8), _different(lambda s: s.code)] = Field(
        [], description="Languages you can learn in. Only what you enter here is ever used."
    )
    resource_language: Language | None = None
    interests: Annotated[
        list[Annotated[str, _one_of(lists.INTERESTS)]], Field(max_length=10), _different(str)
    ] = Field([])
    study_styles: Annotated[
        list[Annotated[str, _one_of(lists.STUDY_STYLES)]], Field(max_length=5), _different(str)
    ] = Field([])
    meeting_preference: MeetingPreference | None = None
    only_shared_language: bool = Field(
        False, description="Suggest only people with a language in common"
    )
    show_in_communities: bool = Field(
        True, description="Whether members of your communities can see this"
    )
    portrait: Annotated[str, _one_of(lists.PORTRAITS)] | None = Field(
        None, description="A drawing you chose, which is shown with your name"
    )


class LearnerProfileIn(_Choices):
    """Replaces everything. A field that is left out is cleared."""

    institution_id: uuid.UUID | None = None


class LearnerProfileOut(_Choices):
    institution: InstitutionOut | None


class AboutOut(Output):
    """What someone lets members of their communities see about them. Self-reported."""

    institution: str | None
    department: str | None
    semester: int | None
    country_code: str | None
    city: str | None
    languages: list[Spoken]
    interests: list[str]
    meeting_preference: MeetingPreference | None
    time_zone: str
