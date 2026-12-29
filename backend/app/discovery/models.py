import uuid
from typing import Any

from sqlalchemy import CheckConstraint, ForeignKey, LargeBinary, UniqueConstraint, text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base, HasId


class Recommendation(HasId, Base):
    """The last thing one person was told about another, for one wanted skill.

    `reasons` never holds goal text or free time. `input_hash` identifies the data used, so that
    a result can be traced to its rules and input.
    """

    __tablename__ = "recommendations"
    __table_args__ = (
        UniqueConstraint(
            "membership_id",
            "suggested_id",
            "wanted_skill_id",
            "kind",
            name="uq_recommendations_suggestion",
        ),
        CheckConstraint("kind IN ('helper', 'together')", name="kind"),
        CheckConstraint("membership_id <> suggested_id", name="not_oneself"),
    )

    membership_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("memberships.id", ondelete="CASCADE")
    )
    suggested_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("memberships.id", ondelete="CASCADE"), index=True
    )
    wanted_skill_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("skills.id", ondelete="CASCADE"))
    taught_skill_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("skills.id", ondelete="CASCADE"))
    kind: Mapped[str] = mapped_column(server_default=text("'helper'"), default="helper")
    reasons: Mapped[list[dict[str, Any]]] = mapped_column(JSONB)
    rule_version: Mapped[str]
    input_hash: Mapped[bytes] = mapped_column(LargeBinary)
