"""Guests, who each get a private copy of the sample."""

from typing import Any

from sqlalchemy.orm import Session


def guest_of(session: Session, user: Any) -> Any:
    """What `GET /me` says about a guest, or None for a real account."""
    return None


def still_open(session: Session, user: Any) -> bool:
    """Whether a guest's copy still exists. Always true for a real account."""
    return True
