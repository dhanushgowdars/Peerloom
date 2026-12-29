"""Opt-in discovery, contacts, private pairs, blocking and reports."""

import uuid

from sqlalchemy import select, union
from sqlalchemy.orm import Session

from app.network.models import Block


def hidden_from(session: Session, user_id: uuid.UUID) -> set[uuid.UUID]:
    """Everyone this person blocked, and everyone who blocked them. Never say which."""
    return set(
        session.scalars(
            union(
                select(Block.blocked_id).where(Block.blocker_id == user_id),
                select(Block.blocker_id).where(Block.blocked_id == user_id),
            )
        )
    )
