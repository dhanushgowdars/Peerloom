import uuid
from typing import Any

from sqlalchemy import CheckConstraint, ForeignKey, Index, func, text
from sqlalchemy.dialects.postgresql import ARRAY, JSONB
from sqlalchemy.orm import Mapped, mapped_column
from sqlalchemy.types import String

from app.db import Base, HasId, HasUpdatedAt


class Institution(HasId, Base):
    """A college or university that people can choose. Nobody checks who studies there."""

    __tablename__ = "institutions"
    __table_args__ = (
        CheckConstraint("country_code ~ '^[A-Z]{2}$'", name="country_code"),
        Index("uq_institutions_name", func.lower(text("name")), "country_code", unique=True),
    )

    name: Mapped[str]
    city: Mapped[str | None]
    country_code: Mapped[str]


class LearnerProfile(HasUpdatedAt, Base):
    """What someone chose to say about themselves. Every field is optional and self-reported.

    Languages are only what the person entered, never a guess from a name, country or skill.
    """

    __tablename__ = "learner_profiles"
    __table_args__ = (
        CheckConstraint("semester BETWEEN 1 AND 12", name="semester"),
        CheckConstraint("country_code ~ '^[A-Z]{2}$'", name="country_code"),
        CheckConstraint("jsonb_typeof(languages) = 'array'", name="languages"),
        CheckConstraint("meeting_preference IN ('online', 'in_person')", name="meeting_preference"),
        Index(None, "institution_id", "department"),
        Index(None, "country_code", "city"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    institution_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("institutions.id", ondelete="SET NULL")
    )
    department: Mapped[str | None]
    semester: Mapped[int | None]
    country_code: Mapped[str | None]
    city: Mapped[str | None]
    # [{"code": "kn", "comfort": "fluent"}], at most 8
    languages: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, server_default=text("'[]'"))
    resource_language: Mapped[str | None]
    interests: Mapped[list[str]] = mapped_column(ARRAY(String), server_default=text("'{}'"))
    study_styles: Mapped[list[str]] = mapped_column(ARRAY(String), server_default=text("'{}'"))
    meeting_preference: Mapped[str | None]
    only_shared_language: Mapped[bool] = mapped_column(server_default=text("false"), default=False)
    # Whether members of the person's own communities can see the fields above
    show_in_communities: Mapped[bool] = mapped_column(server_default=text("true"), default=True)
