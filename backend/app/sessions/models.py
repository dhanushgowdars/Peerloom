import uuid
from datetime import datetime
from typing import Any, Literal

from sqlalchemy import (
    CheckConstraint,
    ForeignKey,
    Index,
    String,
    UniqueConstraint,
    literal_column,
    text,
)
from sqlalchemy.dialects.postgresql import TSTZRANGE, ExcludeConstraint, Range
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.accounts.models import Membership
from app.db import Base, HasId, HasUpdatedAt
from app.profiles.models import Skill

AskStatus = Literal["pending", "accepted", "declined", "withdrawn", "expired"]
SessionStatus = Literal["confirmed", "completed", "cancelled", "not_held", "unconfirmed"]
SeatStatus = Literal["active", "left", "released"]
# In a `together` session nobody teaches. `teacher_id` is then the host: who was asked.
SessionKind = Literal["teach", "together"]

# Every change of state that is allowed. A database trigger also refuses to change a final one.
ASK_CHANGES: dict[str, set[str]] = {"pending": {"accepted", "declined", "withdrawn", "expired"}}
SESSION_CHANGES: dict[str, set[str]] = {
    "confirmed": {"completed", "cancelled", "not_held", "unconfirmed"}
}

_ASK_STATUSES = "status IN ('pending', 'accepted', 'declined', 'withdrawn', 'expired')"


def _member() -> Any:
    return ForeignKey("memberships.id", ondelete="CASCADE")


class SessionRequest(HasId, HasUpdatedAt, Base):
    """One person asking another for a session. Either of them may be the one who teaches."""

    __tablename__ = "requests"
    __table_args__ = (
        CheckConstraint(_ASK_STATUSES, name="status"),
        CheckConstraint("sender_id <> recipient_id", name="not_oneself"),
        CheckConstraint("kind IN ('teach', 'together')", name="kind"),
        CheckConstraint("teacher_id IN (sender_id, recipient_id)", name="teacher"),
        CheckConstraint("ends_at > starts_at", name="times"),
        CheckConstraint("expires_at <= starts_at", name="expiry"),
        # The same thing cannot be asked twice while the first is waiting.
        Index(
            "uq_requests_waiting",
            "sender_id",
            "recipient_id",
            "teacher_id",
            "skill_id",
            "kind",
            unique=True,
            postgresql_where=text("status = 'pending'"),
        ),
        Index(None, "recipient_id"),
        Index(None, "teacher_id"),
        Index(None, "space_id", "status"),
    )

    space_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("spaces.id", ondelete="CASCADE"))
    sender_id: Mapped[uuid.UUID] = mapped_column(_member())
    recipient_id: Mapped[uuid.UUID] = mapped_column(_member())
    teacher_id: Mapped[uuid.UUID] = mapped_column(_member())
    skill_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("skills.id", ondelete="CASCADE"))
    starts_at: Mapped[datetime]
    ends_at: Mapped[datetime]
    expires_at: Mapped[datetime]
    message: Mapped[str | None]
    kind: Mapped[SessionKind] = mapped_column(
        String, server_default=text("'teach'"), default="teach"
    )
    status: Mapped[AskStatus] = mapped_column(String, default="pending")
    # The request that this one answers with another time
    previous_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("requests.id", ondelete="CASCADE"), unique=True
    )

    skill: Mapped[Skill] = relationship(lazy="raise")

    @property
    def learner_id(self) -> uuid.UUID:
        return self.recipient_id if self.teacher_id == self.sender_id else self.sender_id


class Swap(HasId, HasUpdatedAt, Base):
    """Two requests that are accepted together or not at all.

    The proposer is the learner in the first and the teacher in the second.
    """

    __tablename__ = "swaps"
    __table_args__ = (
        CheckConstraint(_ASK_STATUSES, name="status"),
        CheckConstraint("first_request_id <> second_request_id", name="two_requests"),
        CheckConstraint("proposer_id <> partner_id", name="not_oneself"),
        CheckConstraint("(status = 'accepted') = (partner_accepted_at IS NOT NULL)", name="both"),
        UniqueConstraint("first_request_id"),
        UniqueConstraint("second_request_id"),
        Index(None, "proposer_id"),
        Index(None, "partner_id"),
    )

    space_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("spaces.id", ondelete="CASCADE"))
    proposer_id: Mapped[uuid.UUID] = mapped_column(_member())
    partner_id: Mapped[uuid.UUID] = mapped_column(_member())
    first_request_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("requests.id", ondelete="CASCADE")
    )
    second_request_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("requests.id", ondelete="CASCADE")
    )
    expires_at: Mapped[datetime]
    status: Mapped[AskStatus] = mapped_column(String, default="pending")
    proposer_accepted_at: Mapped[datetime]  # Proposing a swap accepts it
    partner_accepted_at: Mapped[datetime | None]


class LearningSession(HasId, HasUpdatedAt, Base):
    __tablename__ = "sessions"
    __table_args__ = (
        CheckConstraint(
            "status IN ('confirmed', 'completed', 'cancelled', 'not_held', 'unconfirmed')",
            name="status",
        ),
        CheckConstraint("seat_count BETWEEN 1 AND 3", name="seat_count"),
        CheckConstraint("kind IN ('teach', 'together')", name="kind"),
        CheckConstraint("ends_at > starts_at", name="times"),
        CheckConstraint("meeting_link LIKE 'https://%'", name="meeting_link"),
        UniqueConstraint("request_id"),
        Index(None, "teacher_id", "starts_at"),
        Index(None, "space_id", "starts_at"),
        Index(None, "swap_id"),
    )

    space_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("spaces.id", ondelete="CASCADE"))
    teacher_id: Mapped[uuid.UUID] = mapped_column(_member())
    skill_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("skills.id", ondelete="CASCADE"))
    request_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("requests.id", ondelete="CASCADE"))
    swap_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("swaps.id", ondelete="CASCADE"))
    starts_at: Mapped[datetime]
    ends_at: Mapped[datetime]
    seat_count: Mapped[int] = mapped_column(default=1)
    kind: Mapped[SessionKind] = mapped_column(
        String, server_default=text("'teach'"), default="teach"
    )
    status: Mapped[SessionStatus] = mapped_column(String, default="confirmed")
    # Goes up with every change that someone else could have missed
    version: Mapped[int] = mapped_column(default=1)
    agenda: Mapped[str | None]
    notes: Mapped[str | None]
    meeting_link: Mapped[str | None]
    # When the other half of a swap is cancelled, its teacher says whether this one still stands.
    kept_at: Mapped[datetime | None]

    skill: Mapped[Skill] = relationship(lazy="raise")
    teacher: Mapped[Membership] = relationship(lazy="raise")
    seats: Mapped[list["Seat"]] = relationship(lazy="raise", order_by="Seat.created_at, Seat.id")


class Seat(HasId, HasUpdatedAt, Base):
    """`left` means the learner gave it up. `released` means the session was cancelled."""

    __tablename__ = "seats"
    __table_args__ = (
        CheckConstraint("status IN ('active', 'left', 'released')", name="status"),
        Index(
            "uq_seats_active",
            "session_id",
            "learner_id",
            unique=True,
            postgresql_where=text("status = 'active'"),
        ),
        Index(None, "learner_id"),
    )

    session_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("sessions.id", ondelete="CASCADE"))
    learner_id: Mapped[uuid.UUID] = mapped_column(_member())
    status: Mapped[SeatStatus] = mapped_column(String, default="active")

    learner: Mapped[Membership] = relationship(lazy="raise")


class Booking(HasId, HasUpdatedAt, Base):
    """Time that one person has given to a session, across every space they belong to."""

    __tablename__ = "bookings"
    __table_args__ = (
        CheckConstraint("status IN ('active', 'released')", name="status"),
        CheckConstraint("NOT isempty(during)", name="during"),
        ExcludeConstraint(
            (literal_column("user_id"), "="),
            (literal_column("during"), "&&"),
            name="ex_bookings_no_overlap",
            using="gist",
            where=text("status = 'active'"),
        ),
        Index(None, "session_id"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    session_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("sessions.id", ondelete="CASCADE"))
    during: Mapped[Range[datetime]] = mapped_column(TSTZRANGE)
    status: Mapped[str] = mapped_column(default="active")


class Reflection(HasId, HasUpdatedAt, Base):
    __tablename__ = "reflections"
    __table_args__ = (
        UniqueConstraint("session_id", "author_id"),
        CheckConstraint("new_level BETWEEN 1 AND 3", name="new_level"),
        Index(None, "author_id"),
    )

    session_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("sessions.id", ondelete="CASCADE"))
    author_id: Mapped[uuid.UUID] = mapped_column(_member())
    happened: Mapped[bool]
    note: Mapped[str | None]  # Only its author can read it
    new_level: Mapped[int | None]
