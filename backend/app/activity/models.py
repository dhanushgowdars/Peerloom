import uuid
from datetime import date, datetime

from sqlalchemy import CheckConstraint, ForeignKey, Index, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base, HasId, HasUpdatedAt


class LearningLog(HasId, HasUpdatedAt, Base):
    """What someone says they worked on that day. Only they can read it."""

    __tablename__ = "learning_log"
    __table_args__ = (
        UniqueConstraint("user_id", "day"),
        CheckConstraint("minutes BETWEEN 15 AND 720", name="minutes"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    day: Mapped[date]
    minutes: Mapped[int]
    skill_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("skills.id", ondelete="SET NULL"))
    note: Mapped[str | None]


class XpEvent(HasId, Base):
    """Something that counted once. `day` is the person's own date, fixed when it was written.

    Points can be 0 when a limit was reached: the day still counts as active.
    """

    __tablename__ = "xp_events"
    __table_args__ = (
        UniqueConstraint("user_id", "kind", "source"),
        CheckConstraint(
            "kind IN ('profile', 'log', 'resource', 'goal', 'learned', 'taught', 'together',"
            " 'swap')",
            name="kind",
        ),
        CheckConstraint("points BETWEEN 0 AND 100", name="points"),
        Index(None, "user_id", "day"),
        Index(None, "space_id", "created_at"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    kind: Mapped[str]
    # What it was for, such as the id of a session or a date
    source: Mapped[str]
    points: Mapped[int]
    day: Mapped[date]
    space_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("spaces.id", ondelete="SET NULL"))
    skill_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("skills.id", ondelete="SET NULL"))
    # Lets the limit for the same two people be checked
    partner_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), index=True
    )


class Notification(HasId, Base):
    """What happened and where to look. Never a copy of what someone wrote."""

    __tablename__ = "notifications"
    __table_args__ = (Index(None, "user_id", "created_at"),)

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    kind: Mapped[str]
    space_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("spaces.id", ondelete="CASCADE"), index=True
    )
    subject_id: Mapped[uuid.UUID | None]
    read_at: Mapped[datetime | None]
