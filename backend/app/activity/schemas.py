import uuid
from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import Field

from app.schemas import Input, Output, PersonRef, SkillRef, Text

ActivityKind = Literal[
    "profile", "log", "resource", "goal", "learned", "taught", "together", "swap"
]
AchievementCode = Literal[
    "first_session", "first_taught", "exchange", "together", "streak_7", "steady_4_weeks",
    "partners_3", "contributor",
]  # fmt: skip
NoticeKind = Literal[
    "request_received", "request_accepted", "request_declined", "session_cancelled",
    "seat_taken", "please_confirm", "session_completed", "contact_received",
    "contact_accepted", "achievement",
]  # fmt: skip


class LogIn(Input):
    minutes: Annotated[int, Field(ge=15, le=720)]
    skill_id: uuid.UUID | None = None
    note: Text | None = None


class LogEntryOut(Output):
    day: date
    minutes: int
    skill: SkillRef | None
    note: str | None


class RankOut(Output):
    number: int
    from_: int = Field(serialization_alias="from")
    next: int | None


class StreakOut(Output):
    current: int
    longest: int
    active_today: bool
    grace_left: bool


class DayOut(Output):
    day: date
    xp: int
    kinds: list[ActivityKind]


class RecentOut(Output):
    day: date
    kind: ActivityKind
    points: int
    skill: SkillRef | None


class AchievementOut(Output):
    code: AchievementCode
    done: int
    needed: int
    earned_on: date | None


class ProgressOut(Output):
    xp: int
    rank: RankOut
    xp_today: int
    daily_limit: int
    today: date
    streak: StreakOut
    days: list[DayOut]
    recent: list[RecentOut]
    achievements: list[AchievementOut]
    log: LogEntryOut | None


class PlaceOut(Output):
    place: int
    person: PersonRef
    xp: int


class MyPlaceOut(Output):
    place: int
    xp: int


class LeaderboardOut(Output):
    joined: bool
    week_start: date
    shown: bool
    needed: int
    top: list[PlaceOut]
    me: MyPlaceOut | None


class JoinIn(Input):
    joined: bool


class NoticeOut(Output):
    id: uuid.UUID
    kind: NoticeKind
    space_id: uuid.UUID | None
    subject_id: uuid.UUID | None
    person: PersonRef | None
    skill: SkillRef | None
    achievement: AchievementCode | None
    read: bool
    created_at: datetime


class NoticesOut(Output):
    items: list[NoticeOut]
    unread: int


class ReadIn(Input):
    ids: Annotated[list[uuid.UUID], Field(max_length=200)] | None = None
