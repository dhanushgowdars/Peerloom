import uuid

from sqlalchemy import ForeignKey, Index
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base, HasId


class Event(HasId, Base):
    """What happened, who did it and when. Never the contents of what they wrote."""

    __tablename__ = "events"
    __table_args__ = (Index(None, "space_id", "created_at"),)

    space_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("spaces.id"))
    # Empty when nobody did it, such as when a request expires
    actor_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"), index=True)
    type: Mapped[str]
    subject_id: Mapped[uuid.UUID]
