import uuid
from datetime import datetime
from typing import Any, Literal

from sqlalchemy import CheckConstraint, ForeignKey, Index, String, UniqueConstraint, func, text
from sqlalchemy.dialects.postgresql import ARRAY, JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base, HasId, HasUpdatedAt
from app.profiles.models import Direction, Skill

ContactStatus = Literal["pending", "accepted", "declined", "withdrawn", "expired", "closed"]
ContactKind = Literal["learn_from", "teach", "together"]


def _person(**options: Any) -> Any:
    return mapped_column(ForeignKey("users.id", ondelete="CASCADE"), **options)


class DiscoveryProfile(HasUpdatedAt, Base):
    """What strangers who also opted in can see. No row means that the person is not in search."""

    __tablename__ = "discovery_profiles"
    __table_args__ = (UniqueConstraint("public_id"),)

    user_id: Mapped[uuid.UUID] = _person(primary_key=True)
    # New at every opt-in, so it cannot be used to follow someone who left.
    public_id: Mapped[uuid.UUID] = mapped_column(default=uuid.uuid4)
    public_name: Mapped[str]
    show_languages: Mapped[bool] = mapped_column(server_default=text("false"), default=False)
    show_country: Mapped[bool] = mapped_column(server_default=text("false"), default=False)
    show_city: Mapped[bool] = mapped_column(server_default=text("false"), default=False)
    show_institution: Mapped[bool] = mapped_column(server_default=text("false"), default=False)
    show_department: Mapped[bool] = mapped_column(server_default=text("false"), default=False)
    # Rough times written for this purpose, such as "1_evening" for Tuesday evening
    usual_times: Mapped[list[str]] = mapped_column(ARRAY(String), server_default=text("'{}'"))
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())


class DiscoverySkill(HasId, Base):
    """A skill that the person published. Only skills from the shared list."""

    __tablename__ = "discovery_skills"
    __table_args__ = (
        UniqueConstraint("user_id", "skill_id", "direction"),
        CheckConstraint("direction IN ('teach', 'learn')", name="direction"),
        CheckConstraint(
            "(direction = 'teach' AND level BETWEEN 1 AND 3 AND target_level IS NULL)"
            " OR (direction = 'learn' AND level BETWEEN 0 AND 2"
            " AND target_level IS NOT NULL AND target_level BETWEEN level + 1 AND 3)",
            name="levels",
        ),
        CheckConstraint("direction = 'learn' OR NOT study_together", name="study_together"),
        Index(None, "skill_id", "direction", "level"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("discovery_profiles.user_id", ondelete="CASCADE")
    )
    skill_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("skills.id", ondelete="CASCADE"))
    direction: Mapped[Direction] = mapped_column(String)
    level: Mapped[int]
    target_level: Mapped[int | None]
    study_together: Mapped[bool] = mapped_column(server_default=text("false"), default=False)

    skill: Mapped[Skill] = relationship(lazy="raise")


class Contact(HasId, HasUpdatedAt, Base):
    """One person asking another, whom they do not know, to connect about one skill."""

    __tablename__ = "contacts"
    __table_args__ = (
        CheckConstraint("sender_id <> recipient_id", name="not_oneself"),
        CheckConstraint("kind IN ('learn_from', 'teach', 'together')", name="kind"),
        CheckConstraint(
            "status IN ('pending', 'accepted', 'declined', 'withdrawn', 'expired', 'closed')",
            name="status",
        ),
        CheckConstraint("status = 'accepted' OR space_id IS NULL", name="space"),
        # One waiting contact for two people, whoever asked
        Index(
            "uq_contacts_waiting",
            func.least(text("sender_id"), text("recipient_id")),
            func.greatest(text("sender_id"), text("recipient_id")),
            unique=True,
            postgresql_where=text("status = 'pending'"),
        ),
        Index(None, "sender_id", "created_at"),
        Index(None, "recipient_id", "status"),
    )

    sender_id: Mapped[uuid.UUID] = _person()
    recipient_id: Mapped[uuid.UUID] = _person()
    skill_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("skills.id", ondelete="CASCADE"))
    kind: Mapped[ContactKind] = mapped_column(String)
    status: Mapped[ContactStatus] = mapped_column(String, default="pending")
    expires_at: Mapped[datetime]
    answered_at: Mapped[datetime | None]
    # The private pair that agreeing created
    space_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("spaces.id", ondelete="SET NULL"), index=True
    )

    skill: Mapped[Skill] = relationship(lazy="raise")


class Block(HasId, Base):
    """Works in both directions. The blocked person is never told."""

    __tablename__ = "blocks"
    __table_args__ = (
        UniqueConstraint("blocker_id", "blocked_id", "place"),
        CheckConstraint("blocker_id <> blocked_id", name="not_oneself"),
        CheckConstraint("place IN ('everywhere', 'discovery', 'community')", name="place"),
        Index(None, "blocked_id"),
    )

    blocker_id: Mapped[uuid.UUID] = _person()
    blocked_id: Mapped[uuid.UUID] = _person()
    # The name shown when blocking. Looking one up later could tie a public name to a member.
    seen_name: Mapped[str | None]
    # A block in discovery does not hide the same person in a community, and the other way
    # round. If it did, blocking would show who is behind a public name.
    place: Mapped[str] = mapped_column(server_default=text("'everywhere'"), default="everywhere")


class Report(HasId, Base):
    """For the person who runs the service. Holds a copy of what the reporter could see."""

    __tablename__ = "reports"
    __table_args__ = (
        CheckConstraint(
            "reason IN ('harassment', 'unsafe_link', 'pretending', 'spam', 'other')", name="reason"
        ),
        CheckConstraint("status IN ('open', 'resolved')", name="status"),
        Index(None, "status", "created_at"),
    )

    reporter_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    reported_id: Mapped[uuid.UUID] = _person(index=True)
    reason: Mapped[str]
    detail: Mapped[str | None]
    evidence: Mapped[dict[str, Any]] = mapped_column(JSONB)
    status: Mapped[str] = mapped_column(default="open")
    resolved_at: Mapped[datetime | None]
