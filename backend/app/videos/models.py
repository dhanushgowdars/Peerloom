"""What YouTube's own API found. Nobody reviewed any of it.

YouTube allows its data to be kept for 30 days at most. After that it is read again or cleared,
so everything that came from YouTube, apart from the id, can be empty.
"""

import uuid
from datetime import datetime

from sqlalchemy import CheckConstraint, ForeignKey, Index, LargeBinary, UniqueConstraint
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base, HasId


class Video(HasId, Base):
    """One video or playlist on YouTube."""

    __tablename__ = "videos"
    __table_args__ = (
        UniqueConstraint("kind", "youtube_id"),
        CheckConstraint("kind IN ('video', 'playlist')", name="kind"),
        CheckConstraint("youtube_id ~ '^[A-Za-z0-9_-]{5,64}$'", name="youtube_id"),
        Index(None, "read_at"),
    )

    kind: Mapped[str]
    youtube_id: Mapped[str]
    title: Mapped[str | None]
    channel: Mapped[str | None]
    thumbnail_url: Mapped[str | None]
    published_at: Mapped[datetime | None]
    seconds: Mapped[int | None]  # Of a video
    videos_inside: Mapped[int | None]  # Of a playlist
    language: Mapped[str | None]  # Only when the channel stated it
    # When YouTube was last asked about it. Empty once the details were cleared.
    read_at: Mapped[datetime | None]


class VideoSearch(Base):
    """What one search found, for everyone who searches the same. The words are not kept."""

    __tablename__ = "video_searches"
    __table_args__ = (Index(None, "read_at"),)

    key_hash: Mapped[bytes] = mapped_column(LargeBinary, primary_key=True)
    video_ids: Mapped[list[str]] = mapped_column(JSONB)  # In the order of YouTube
    read_at: Mapped[datetime]


class VideoMark(Base):
    """What one person said about a video. Opening a link is never recorded."""

    __tablename__ = "video_marks"

    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    video_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("videos.id", ondelete="CASCADE"), primary_key=True
    )
    saved_at: Mapped[datetime | None]
    finished_at: Mapped[datetime | None]


class SessionVideo(Base):
    __tablename__ = "session_videos"

    session_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("sessions.id", ondelete="CASCADE"), primary_key=True
    )
    video_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("videos.id", ondelete="CASCADE"), primary_key=True
    )
    position: Mapped[int]
