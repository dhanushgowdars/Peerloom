import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import func
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base, HasId


class Sandbox(HasId, Base):
    """One guest's private copy of the sample. Deleting this row deletes everything in it.

    A database trigger refuses a membership or a contact between two sandboxes, or between a
    sandbox and the real service.
    """

    __tablename__ = "sandboxes"

    scenario: Mapped[str]
    variant: Mapped[int]
    # What the guest entered with, so that Reset can make the same copy again
    profile: Mapped[dict[str, Any]] = mapped_column(JSONB)
    last_used_at: Mapped[datetime] = mapped_column(server_default=func.now())
    expires_at: Mapped[datetime] = mapped_column(index=True)
    # No foreign key, because the user already points here.
    guest_id: Mapped[uuid.UUID | None] = mapped_column()
