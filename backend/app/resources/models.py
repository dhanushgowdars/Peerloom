import uuid
from datetime import date, datetime

from sqlalchemy import CheckConstraint, ForeignKey, Index, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base, HasId
from app.profiles.models import Skill


class Resource(HasId, Base):
    """A link that was opened and checked before it was added. The server never fetches it."""

    __tablename__ = "resources"
    __table_args__ = (
        UniqueConstraint("url"),
        CheckConstraint("url LIKE 'https://%'", name="url"),
        CheckConstraint(
            "kind IN ('video', 'playlist', 'course', 'article', 'reference', 'exercises')",
            name="kind",
        ),
        CheckConstraint(
            "level_from BETWEEN 0 AND 3 AND level_to BETWEEN level_from AND 3", name="levels"
        ),
        Index(None, "skill_id"),
    )

    skill_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("skills.id", ondelete="CASCADE"))
    title: Mapped[str]
    publisher: Mapped[str]
    url: Mapped[str]
    kind: Mapped[str]
    # Useful for someone whose level now is between these
    level_from: Mapped[int]
    level_to: Mapped[int]
    language: Mapped[str]
    checked_on: Mapped[date]
    # Dropped from the list, but still named where someone saved or used it
    retired: Mapped[bool] = mapped_column(default=False)

    skill: Mapped[Skill] = relationship(lazy="raise")


class ResourceMark(Base):
    """What one person said about a resource. Opening a link is never recorded."""

    __tablename__ = "resource_marks"

    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    resource_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("resources.id", ondelete="CASCADE"), primary_key=True
    )
    saved_at: Mapped[datetime | None]
    finished_at: Mapped[datetime | None]


class SessionResource(Base):
    __tablename__ = "session_resources"

    session_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("sessions.id", ondelete="CASCADE"), primary_key=True
    )
    resource_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("resources.id", ondelete="CASCADE"), primary_key=True
    )
    position: Mapped[int]


class PathStep(HasId, Base):
    """One step of a path that two people can follow together."""

    __tablename__ = "path_steps"
    __table_args__ = (UniqueConstraint("path", "position"),)

    path: Mapped[str]
    path_title: Mapped[str]
    skill_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("skills.id", ondelete="CASCADE"))
    position: Mapped[int]
    title: Mapped[str]
    do_together: Mapped[str]
    resource_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("resources.id", ondelete="CASCADE"))
