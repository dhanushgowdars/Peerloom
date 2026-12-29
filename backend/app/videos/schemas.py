import uuid
from datetime import datetime
from typing import Annotated, Literal

from pydantic import AfterValidator, Field

from app.schemas import Input, Output, _clean

VideoKind = Literal["video", "playlist"]
VideoLevel = Literal["beginner", "intermediate", "advanced"]
State = Literal["ok", "off", "used_up", "wait", "unavailable"]


def _words(value: str) -> str:
    value = " ".join(_clean(value).split())
    if not 2 <= len(value) <= 80:
        raise ValueError("Enter 2 to 80 characters")
    return value


Words = Annotated[str, AfterValidator(_words)]


class VideoOut(Output):
    """Found by YouTube. Nobody reviewed it.

    The details are null once they had to be cleared after 30 days. The link always works.
    """

    id: uuid.UUID
    kind: VideoKind
    url: str
    title: str | None
    channel: str | None
    thumbnail_url: str | None
    published_at: datetime | None
    seconds: int | None = Field(description="Length of a video")
    videos_inside: int | None = Field(description="Number of videos in a playlist")
    language: str | None = Field(description="Only when the channel stated it")
    saved: bool
    finished: bool = Field(description="Only what the person said")


class FoundVideosOut(Output):
    state: State = Field(
        description="`off`: this server has no key. `used_up`: the searches of the whole server"
        " are used up for today. `wait`: this person, or all guests together, searched often"
        " enough for now. `unavailable`: YouTube did not answer."
    )
    items: list[VideoOut] = Field(description="In the order of YouTube")
    read_at: datetime | None = Field(description="When YouTube was asked")
    again_at: datetime | None = Field(description="With `used_up` and `wait`")
    search_url: str = Field(description="The same search on YouTube itself. Always works.")


class VideoIdeaOut(Output):
    words: str
    level: VideoLevel
    because: str


class VideoIdeasOut(Output):
    items: list[VideoIdeaOut]


class VideosOut(Output):
    items: list[VideoOut]


class VideoMarkIn(Input):
    saved: bool
    finished: bool


class SessionVideosIn(Input):
    video_ids: Annotated[list[uuid.UUID], Field(max_length=10)]
