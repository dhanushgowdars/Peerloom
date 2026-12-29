import uuid
from datetime import date
from typing import Literal

from sqlalchemy import (
    CheckConstraint,
    ForeignKey,
    Index,
    String,
    UniqueConstraint,
    func,
    literal_column,
    text,
)
from sqlalchemy.dialects.postgresql import ExcludeConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base, HasId, HasUpdatedAt

Direction = Literal["teach", "learn"]
GoalStatus = Literal["active", "achieved", "dropped"]


class Skill(HasId, Base):
    """A skill in the shared list, or one that an organiser added to a single space."""

    __tablename__ = "skills"
    __table_args__ = (
        Index(
            "uq_skills_space_name",
            "space_id",
            func.lower(text("name")),
            unique=True,
            postgresql_nulls_not_distinct=True,
        ),
    )

    space_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("spaces.id", ondelete="CASCADE"))
    name: Mapped[str]
    area: Mapped[str]


class SkillLink(HasId, Base):
    """`related` works in both directions. `needed_first` means a before b."""

    __tablename__ = "skill_links"
    __table_args__ = (
        CheckConstraint("skill_a_id <> skill_b_id", name="not_itself"),
        CheckConstraint("kind IN ('related', 'needed_first')", name="kind"),
        # Order is ignored, so the same pair cannot be linked again in reverse.
        Index(
            "uq_skill_links_pair",
            func.least(text("skill_a_id"), text("skill_b_id")),
            func.greatest(text("skill_a_id"), text("skill_b_id")),
            "kind",
            unique=True,
        ),
    )

    skill_a_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("skills.id", ondelete="CASCADE"))
    skill_b_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("skills.id", ondelete="CASCADE"))
    kind: Mapped[str]


class MemberSkill(HasId, HasUpdatedAt, Base):
    """Levels are self-reported: 0 new, 1 basics, 2 working, 3 advanced."""

    __tablename__ = "member_skills"
    __table_args__ = (
        UniqueConstraint("membership_id", "skill_id", "direction"),
        CheckConstraint("direction IN ('teach', 'learn')", name="direction"),
        CheckConstraint(
            "(direction = 'teach' AND level BETWEEN 1 AND 3 AND target_level IS NULL)"
            " OR (direction = 'learn' AND level BETWEEN 0 AND 2"
            " AND target_level IS NOT NULL AND target_level BETWEEN level + 1 AND 3)",
            name="levels",
        ),
        CheckConstraint("direction = 'learn' OR NOT study_together", name="study_together"),
        Index(None, "skill_id", "direction"),
    )

    membership_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("memberships.id", ondelete="CASCADE")
    )
    skill_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("skills.id", ondelete="CASCADE"))
    direction: Mapped[Direction] = mapped_column(String)
    level: Mapped[int]
    target_level: Mapped[int | None]
    # Whether others may ask this person to teach the skill.
    open_to_requests: Mapped[bool] = mapped_column(server_default=text("true"), default=True)
    # Whether this person would learn the skill together with someone at about the same level
    study_together: Mapped[bool] = mapped_column(server_default=text("false"), default=False)

    skill: Mapped[Skill] = relationship(lazy="raise")


class Goal(HasId, HasUpdatedAt, Base):
    __tablename__ = "goals"
    __table_args__ = (
        CheckConstraint("status IN ('active', 'achieved', 'dropped')", name="status"),
        Index(None, "membership_id"),
    )

    membership_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("memberships.id", ondelete="CASCADE")
    )
    skill_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("skills.id", ondelete="CASCADE"))
    text: Mapped[str]
    target_date: Mapped[date | None]
    status: Mapped[GoalStatus] = mapped_column(String, default="active")

    skill: Mapped[Skill] = relationship(lazy="raise")


class Availability(HasId, Base):
    """Weekly free time, as local minutes from midnight. Monday is 0."""

    __tablename__ = "availability"
    __table_args__ = (
        CheckConstraint("weekday BETWEEN 0 AND 6", name="weekday"),
        CheckConstraint(
            "start_minute >= 0 AND start_minute < end_minute AND end_minute <= 1440", name="minutes"
        ),
        ExcludeConstraint(
            (literal_column("membership_id"), "="),
            (literal_column("weekday"), "="),
            (literal_column("int4range(start_minute, end_minute)"), "&&"),
            name="ex_availability_no_overlap",
            using="gist",
        ),
    )

    membership_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("memberships.id", ondelete="CASCADE")
    )
    weekday: Mapped[int]
    start_minute: Mapped[int]
    end_minute: Mapped[int]
    time_zone: Mapped[str]
