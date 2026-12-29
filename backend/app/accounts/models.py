import uuid
from datetime import datetime
from typing import Literal

from sqlalchemy import (
    CheckConstraint,
    ForeignKey,
    Index,
    LargeBinary,
    String,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base, HasId, HasUpdatedAt
from app.permissions import Role


class User(HasId, HasUpdatedAt, Base):
    __tablename__ = "users"
    __table_args__ = (Index("uq_users_email_lower", func.lower(text("email")), unique=True),)

    display_name: Mapped[str]
    email: Mapped[str]
    # Sample accounts have no password. They can only be entered in demo mode.
    password_hash: Mapped[str | None]
    time_zone: Mapped[str]
    is_sample: Mapped[bool] = mapped_column(server_default=text("false"), default=False)
    # The row stays after an account is deleted, without anything that identifies the person.
    deleted_at: Mapped[datetime | None]
    # The person who runs the service can stop an account from signing in.
    suspended_at: Mapped[datetime | None]
    # A drawing that the person chose, such as "peeps-07". Empty means initials.
    portrait: Mapped[str | None]
    # Set for everyone inside a guest's private copy of the sample
    sandbox_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("sandboxes.id", ondelete="CASCADE"), index=True
    )


class KnownDevice(HasId, Base):
    """A browser that has signed in to this account. It proves nothing except that."""

    __tablename__ = "known_devices"
    __table_args__ = (UniqueConstraint("token_hash"),)

    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    token_hash: Mapped[bytes] = mapped_column(LargeBinary)
    expires_at: Mapped[datetime]


class UserSession(HasId, Base):
    __tablename__ = "user_sessions"
    __table_args__ = (UniqueConstraint("token_hash"),)

    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    token_hash: Mapped[bytes] = mapped_column(LargeBinary)
    expires_at: Mapped[datetime]
    revoked_at: Mapped[datetime | None]


class Space(HasId, HasUpdatedAt, Base):
    __tablename__ = "spaces"
    __table_args__ = (CheckConstraint("kind IN ('group', 'pair')", name="kind"),)

    name: Mapped[str]
    time_zone: Mapped[str]
    is_sample: Mapped[bool] = mapped_column(server_default=text("false"), default=False)
    # A pair is a private space for two people who agreed to connect. A trigger keeps it at two.
    kind: Mapped[Literal["group", "pair"]] = mapped_column(
        String, server_default=text("'group'"), default="group"
    )
    sandbox_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("sandboxes.id", ondelete="CASCADE"), index=True
    )


class Membership(HasId, HasUpdatedAt, Base):
    __tablename__ = "memberships"
    __table_args__ = (
        UniqueConstraint("user_id", "space_id"),
        CheckConstraint("role IN ('member', 'organiser')", name="role"),
        CheckConstraint("status IN ('active', 'left', 'removed')", name="status"),
        CheckConstraint("(status = 'active') = (ended_at IS NULL)", name="ended"),
        CheckConstraint("weekly_limit BETWEEN 1 AND 20", name="weekly_limit"),
        CheckConstraint(
            "preferred_relationship IN ('mentor', 'together', 'exchange')",
            name="preferred_relationship",
        ),
        Index(None, "space_id", "status"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    space_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("spaces.id", ondelete="CASCADE"))
    role: Mapped[Role] = mapped_column(String, default="member")
    status: Mapped[str] = mapped_column(default="active")
    # How many sessions this person is willing to teach in a week.
    weekly_limit: Mapped[int] = mapped_column(default=3)
    ended_at: Mapped[datetime | None]
    # The kind of partner this person would like first. Only they can see it.
    preferred_relationship: Mapped[str | None]
    # Nobody is on a leaderboard until they join it.
    on_leaderboard: Mapped[bool] = mapped_column(server_default=text("false"), default=False)

    # Only in a pair: the name that this person chose for discovery (D90). Empty in a community,
    # after the account is deleted, and in a few pairs that are older than this rule.
    shown_name: Mapped[str | None]

    user: Mapped[User] = relationship(lazy="raise")
    space: Mapped[Space] = relationship(lazy="raise")

    @property
    def name(self) -> str:
        """The only name of this person that others may see here. In SQL, use NAME_HERE."""
        return self.shown_name or self.user.display_name


NAME_HERE = func.coalesce(Membership.shown_name, User.display_name)


class Invite(HasId, Base):
    __tablename__ = "invites"
    __table_args__ = (
        UniqueConstraint("code_hash"),
        CheckConstraint("max_uses BETWEEN 1 AND 500", name="max_uses"),
        CheckConstraint("use_count BETWEEN 0 AND max_uses", name="use_count"),
        Index(None, "space_id"),
    )

    space_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("spaces.id", ondelete="CASCADE"))
    created_by: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"))
    code_hash: Mapped[bytes] = mapped_column(LargeBinary)
    expires_at: Mapped[datetime]
    max_uses: Mapped[int]
    use_count: Mapped[int] = mapped_column(default=0)
    revoked_at: Mapped[datetime | None]
