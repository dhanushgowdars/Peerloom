import uuid
from datetime import UTC, datetime
from typing import Annotated, Self

from pydantic import AfterValidator, AwareDatetime, Field, StringConstraints, model_validator

from app.schemas import Input, Output, PersonRef, SkillRef, Text
from app.sessions.models import AskStatus, SessionKind, SessionStatus


def _minute(value: datetime) -> datetime:
    if value.second or value.microsecond:
        raise ValueError("Use whole minutes")
    try:
        return value.astimezone(UTC)
    except OverflowError as error:
        raise ValueError("This time is out of range") from error


def _link(value: str) -> str:
    if not value.startswith("https://") or len(value) < 12 or any(c.isspace() for c in value):
        raise ValueError("Use a full address that starts with https://")
    return value


Start = Annotated[
    AwareDatetime,
    AfterValidator(_minute),
    Field(description="With its offset from UTC", examples=["2027-01-14T18:00:00+05:30"]),
]
Minutes = Annotated[int, Field(ge=15, le=180)]
LongText = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True,
        min_length=1,
        max_length=2000,
        pattern=r"^[^\x00-\x08\x0b-\x1f\x7f]*$",
    ),
]
Link = Annotated[
    str,
    StringConstraints(strip_whitespace=True, max_length=500, pattern=r"^[\x21-\x7e]+$"),
    AfterValidator(_link),
]
Version = Annotated[int, Field(ge=1, description="The version you last read")]


class WantedIn(Input):
    skill_id: uuid.UUID
    starts_at: Start
    minutes: Minutes = 60


class RequestIn(WantedIn):
    """Ask someone to teach you, or to learn a skill together with you.

    A teacher must be open to requests for the skill. To learn together, you must both be
    learning it with `study_together` on. In a private pair it is enough that you both learn it.
    """

    to: uuid.UUID = Field(description="Their membership")
    message: Text | None = None
    kind: SessionKind = "teach"


class AnotherTimeIn(Input):
    starts_at: Start
    minutes: Minutes = 60
    message: Text | None = None


class SwapIn(Input):
    """Propose two sessions, one in each direction."""

    to: uuid.UUID = Field(description="Their membership")
    learn: WantedIn = Field(description="What they would teach you")
    teach: WantedIn = Field(description="What you would teach them")
    message: Text | None = None


class RequestOut(Output):
    id: uuid.UUID
    sender: PersonRef
    recipient: PersonRef
    teacher_id: uuid.UUID
    skill: SkillRef
    starts_at: datetime
    ends_at: datetime
    expires_at: datetime
    message: str | None
    kind: SessionKind = Field(description="`together` means that nobody teaches")
    status: AskStatus
    previous_id: uuid.UUID | None = Field(description="The request this answers with another time")
    swap_id: uuid.UUID | None
    created_at: datetime


class SwapOut(Output):
    id: uuid.UUID
    status: AskStatus
    expires_at: datetime
    learn: RequestOut = Field(description="What the proposer would learn")
    teach: RequestOut = Field(description="What the proposer would teach")


class SwapHalf(Output):
    session_id: uuid.UUID
    status: SessionStatus
    decision_needed: bool = Field(
        description="The other half was cancelled, and you choose to keep or cancel this one"
    )


class Answer(Output):
    person_id: uuid.UUID
    happened: bool


class MyReflection(Output):
    happened: bool
    note: str | None
    new_level: int | None


class SessionOut(Output):
    id: uuid.UUID
    skill: SkillRef
    teacher: PersonRef
    learners: list[PersonRef]
    i_teach: bool
    starts_at: datetime
    ends_at: datetime
    seat_count: int
    kind: SessionKind = Field(
        description="In a `together` session nobody teaches, and `teacher` is only the host"
    )
    status: SessionStatus
    version: int
    agenda: str | None
    notes: str | None
    meeting_link: str | None
    other_half: SwapHalf | None = Field(description="For your own swap")
    answers: list[Answer] = Field(description="Who said that it took place, or did not")
    answers_conflict: bool
    my_reflection: MyReflection | None
    answer_by: datetime = Field(
        description="After this, a session that nobody settled becomes unconfirmed for good"
    )


class WaitingOut(Output):
    """What is waiting for you in this space. Nothing is sent, so an interface should ask."""

    to_answer: int = Field(description="Requests and swaps. A swap counts once.")
    to_confirm: int = Field(description="Finished sessions where you have not said what happened")
    to_decide: int = Field(description="Halves of a swap to keep or cancel")
    cancelled_on_you: int = Field(description="Cancelled for you, before their original time")


class SwapConfirmed(Output):
    sessions: list[SessionOut]


class OpenSessionOut(Output):
    id: uuid.UUID
    skill: SkillRef
    teacher: PersonRef
    starts_at: datetime
    ends_at: datetime
    seat_count: int
    kind: SessionKind
    seats_free: int


class OpenSessionsOut(Output):
    items: list[OpenSessionOut]


class SessionPatch(Input):
    """Agenda and notes can be changed by anyone taking part. The rest is for the teacher or host.

    In a private pair, a link must be from Jitsi, Google Meet, Zoom or Microsoft Teams.
    """

    version: Version
    agenda: LongText | None = None
    notes: LongText | None = None
    meeting_link: Link | None = None
    seat_count: Annotated[int, Field(ge=1, le=3)] = 1

    @model_validator(mode="after")
    def _something(self) -> Self:
        if self.model_fields_set <= {"version"}:
            raise ValueError("Send at least one change")
        return self


class CancelIn(Input):
    version: Version


class CancelOut(Output):
    """What cancelling would do, or has done."""

    session_id: uuid.UUID
    version: int
    session_ends: bool = Field(description="False if you only give up your seat")
    affected: list[PersonRef]
    other_half_continues: bool = Field(description="The other half of a swap is not cancelled")


class ReflectionIn(Input):
    happened: bool
    note: LongText | None = Field(None, description="Only you can read this")
    new_level: Annotated[int, Field(ge=1, le=3)] | None = Field(
        None,
        description="For learners, and for both people who learn together. Self-reported, and "
        "never lowers a level.",
    )
