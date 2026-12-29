"""Limits on repeated attempts, counted in PostgreSQL so that every process shares them."""

import hashlib
from collections.abc import Callable
from datetime import datetime, timedelta

from fastapi import Request
from sqlalchemy import LargeBinary, case, delete, func
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Mapped, Session, mapped_column

from app.db import Base
from app.errors import Problem


class RateLimit(Base):
    __tablename__ = "rate_limits"

    key_hash: Mapped[bytes] = mapped_column(LargeBinary, primary_key=True)
    window_start: Mapped[datetime]
    count: Mapped[int]


# Attempts allowed for each window. A class can share one address, so those are generous.
LIMITS: dict[str, tuple[int, timedelta]] = {
    "sign_in_address": (300, timedelta(minutes=15)),
    "sign_in_account": (100, timedelta(minutes=15)),
    "sign_in_account_address": (10, timedelta(minutes=15)),
    "sign_in_known_device": (10, timedelta(minutes=15)),
    "password_check": (10, timedelta(minutes=15)),
    "register_address": (100, timedelta(hours=1)),
    "invite_address": (300, timedelta(minutes=15)),
    "demo_address": (100, timedelta(minutes=15)),
    "guest_address": (20, timedelta(hours=1)),
    "guest_reset_address": (60, timedelta(hours=1)),
    "guest_changes": (120, timedelta(minutes=10)),
    # For one account. Contacts are counted from the contacts themselves, in app/network.
    "discovery_search": (60, timedelta(hours=1)),
    "discovery_view": (200, timedelta(days=1)),
    # Also counts searches that were answered without YouTube. See app/videos/limits.py.
    "video_search": (120, timedelta(hours=1)),
    "report": (10, timedelta(days=1)),
}


def _key(limit: str, *parts: str) -> bytes:
    return hashlib.sha256("\0".join((limit, *parts)).encode()).digest()


def client_address(request: Request) -> str:
    header = request.app.state.settings.address_header
    if header and (address := request.headers.get(header)):
        return str(address)
    return request.client.host if request.client else "unknown"


def count_attempt(request: Request, limit: str, *parts: str) -> None:
    """Count an attempt, and refuse it once the limit is passed.

    This uses its own transaction, so that a failed attempt is still counted. Call it before
    the request's own database work, so that a request never holds two connections.
    """
    allowed, window = LIMITS[limit]
    now = func.now()
    with request.app.state.session_factory.begin() as session:
        expired = RateLimit.window_start < now - window
        count = session.scalar(
            insert(RateLimit)
            .values(key_hash=_key(limit, *parts), window_start=now, count=1)
            .on_conflict_do_update(
                index_elements=[RateLimit.key_hash],
                set_={
                    "count": case((expired, 1), else_=RateLimit.count + 1),
                    "window_start": case((expired, now), else_=RateLimit.window_start),
                },
            )
            .returning(RateLimit.count)
        )
    if count is not None and count > allowed:
        raise Problem(429, "too_many_attempts", "Too many attempts. Wait a while and try again.")


def forget_old(session: Session) -> None:
    """Delete counters that no longer matter. Some are made from the address of a visitor."""
    old = RateLimit.window_start < func.now() - timedelta(days=1)
    session.execute(delete(RateLimit).where(old))


def forget_attempts(session: Session, limit: str, *parts: str) -> None:
    """Clear one counter after a success, and tidy up counters that no longer matter."""
    session.execute(
        delete(RateLimit).where(
            (RateLimit.key_hash == _key(limit, *parts))
            | (RateLimit.window_start < func.now() - timedelta(days=1))
        )
    )


def by_address(limit: str) -> Callable[[Request], None]:
    """A route dependency that limits attempts from one address."""

    def check(request: Request) -> None:
        count_attempt(request, limit, client_address(request))

    return check
