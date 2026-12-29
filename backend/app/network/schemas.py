import re
import uuid
from datetime import datetime
from typing import Annotated, Literal, Self

from pydantic import AfterValidator, Field, StringConstraints, model_validator

from app.discovery.schemas import SharedTime
from app.network.matching import USUAL_TIMES
from app.network.models import ContactKind, ContactStatus
from app.network.pool import Scope
from app.profiles.models import Direction
from app.profiles.schemas import Level
from app.schemas import Input, Name, Output, PersonRef, SkillRef, _clean

# Nothing may lead away from Peerloom before both people have agreed.
_CONTACT_DETAILS = re.compile(
    r"://|www\.|[@/\\]|(?:\d[\s().+-]*){6}"
    r"|\.(?:com|net|org|io|me|co|in|gg|ly|app|dev|link|xyz|info|tk|ru|cn|uk|de)\b",
    re.IGNORECASE,
)


def _no_contact_details(value: str) -> str:
    if _CONTACT_DETAILS.search(value):
        raise ValueError("Leave out links, addresses and phone numbers")
    return value


def _usual_times(value: list[str]) -> list[str]:
    if unknown := set(value) - set(USUAL_TIMES):
        raise ValueError(f"Unknown time: {min(unknown)[:40]}")
    return sorted(set(value), key=USUAL_TIMES.index)


# --- My profile -------------------------------------------------------------------------


class Show(Input):
    """Every field is hidden until it is switched on."""

    model_config = {"extra": "forbid", "from_attributes": True}

    languages: bool = False
    country: bool = False
    city: bool = False
    institution: bool = False
    department: bool = False


class PublishedSkillIn(Input):
    skill_id: uuid.UUID
    direction: Direction
    level: Level
    target_level: Level | None = None
    study_together: bool = False

    @model_validator(mode="after")
    def levels_fit(self) -> Self:
        if self.direction == "teach":
            if self.level < 1 or self.target_level is not None:
                raise ValueError("Teaching needs a level of at least 1 and no target level")
            if self.study_together:
                raise ValueError("Learn together only what you are learning")
        elif self.target_level is None or self.target_level <= self.level:
            raise ValueError("Choose a target above your current level")
        return self


class DiscoveryIn(Input):
    public_name: Annotated[Name, AfterValidator(_no_contact_details)]
    show: Show = Show()
    usual_times: Annotated[list[str], Field(max_length=28), AfterValidator(_usual_times)] = []
    skills: Annotated[list[PublishedSkillIn], Field(min_length=1, max_length=20)]

    @model_validator(mode="after")
    def each_skill_once(self) -> Self:
        if len({(s.skill_id, s.direction) for s in self.skills}) < len(self.skills):
            raise ValueError("The same skill is listed twice")
        return self


class PublishedSkillOut(Output):
    skill: SkillRef
    direction: Direction
    level: int = Field(description="Self-reported")
    target_level: int | None
    study_together: bool


class DiscoveryOut(Output):
    on: bool = Field(description="Whether other people who switched this on can find you")
    available: bool = Field(description="Whether this server offers discovery")
    public_name: str
    show: Show
    usual_times: list[str]
    skills: list[PublishedSkillOut]


# --- Finding people ---------------------------------------------------------------------

Relation = Literal["any", "mentor", "together", "exchange", "can_help"]
LanguageCode = Annotated[str, StringConstraints(pattern=r"^[a-z]{2,3}$")]


class FoundReasonOut(Output):
    code: Literal[
        "teaches_skill",
        "level_above",
        "can_swap",
        "both_learning",
        "same_level",
        "near_level",
        "same_target",
        "shared_time",
        "no_shared_time",
        "shared_language",
        "partly_shared_language",
        "no_shared_language",
        "language_not_listed",
    ]
    skills: list[SkillRef] = Field([])
    levels: int | None = Field(None, description="How far above you, or their own level")
    goals: list[str] = Field([], description="Always empty here. Goals are never published.")
    times: list[SharedTime] = Field(
        [], description="Your own usual times, when they are usually free too. Never exact."
    )
    languages: list[str] = Field([])
    interests: list[str] = Field([], description="Always empty here")


class FoundPersonOut(Output):
    person: PersonRef = Field(description="The id works in discovery only")
    relationship: Literal["mentor", "together", "can_help"]
    exchange: bool
    wanted: SkillRef
    reasons: list[FoundReasonOut]
    warnings: list[FoundReasonOut]
    local_time_difference: int | None = Field(
        description="Minutes ahead of you. Null unless they show a country or city."
    )
    country_code: str | None


class FoundOut(Output):
    """People in order, best first. There is no total and no score."""

    items: list[FoundPersonOut]
    pool_limited: bool = Field(description="More people fit than could be compared")
    more: bool
    wider: Scope | None = Field(description="When nobody was found: a wider scope that has people")
    time_zone: str


class ContactOut(Output):
    id: uuid.UUID
    i_sent: bool
    person: PersonRef = Field(description="With the public name, until both agree")
    skill: SkillRef
    kind: ContactKind
    status: ContactStatus
    expires_at: datetime
    space_id: uuid.UUID | None = Field(description="The private pair, once both agree")


class SpokenOut(Output):
    code: str
    comfort: str


class PublicPersonOut(Output):
    """Null or empty means that the person does not show it, or did not enter it."""

    person: PersonRef
    skills: list[PublishedSkillOut]
    languages: list[SpokenOut] | None
    country_code: str | None
    city: str | None
    institution: str | None = Field(description="What they say. Nobody checks it.")
    department: str | None
    usual_times: list[str]
    contact: ContactOut | None = Field(description="Between you, if waiting or accepted")


# --- Contacts and pairs -----------------------------------------------------------------


class ContactIn(Input):
    to: uuid.UUID
    skill_id: uuid.UUID
    kind: ContactKind


class ContactsOut(Output):
    items: list[ContactOut]


class PairOut(Output):
    space_id: uuid.UUID
    my_membership_id: uuid.UUID
    partner: PersonRef
    since: datetime
    ended: bool = Field(description="The other person has left. You can still read the past.")


class PairsOut(Output):
    items: list[PairOut]


# --- Safety -----------------------------------------------------------------------------


class WhoIn(Input):
    """Someone in one of your spaces, or someone in discovery."""

    space_id: uuid.UUID | None = None
    membership_id: uuid.UUID | None = None
    public_id: uuid.UUID | None = None

    @model_validator(mode="after")
    def one_way(self) -> Self:
        in_space = (self.space_id is not None, self.membership_id is not None)
        if in_space not in {(True, True), (False, False)} or in_space[0] == bool(self.public_id):
            raise ValueError("Send a space and membership, or a public id")
        return self


Detail = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=1, max_length=1000),
    AfterValidator(_clean),
]


class ReportIn(WhoIn):
    reason: Literal["harassment", "unsafe_link", "pretending", "spam", "other"]
    detail: Detail | None = None
    also_block: bool = True


class BlockedOut(Output):
    id: uuid.UUID
    name: str


class BlockedListOut(Output):
    items: list[BlockedOut]
