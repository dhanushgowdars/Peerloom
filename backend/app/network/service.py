"""Opt-in discovery, contacts, private pairs, blocking and reports."""

import uuid
from dataclasses import dataclass

from sqlalchemy import select, union
from sqlalchemy.orm import Session

from app.network.models import Block, Contact, DiscoveryProfile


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


# --- For activity (read only) -----------------------------------------------------------


@dataclass(frozen=True)
class ContactFacts:
    sender_id: uuid.UUID  # Users
    recipient_id: uuid.UUID
    skill_id: uuid.UUID


def contact_facts(session: Session, id_: uuid.UUID) -> ContactFacts:
    row = session.get_one(Contact, id_)
    return ContactFacts(row.sender_id, row.recipient_id, row.skill_id)


def public_names(session: Session, ids: set[uuid.UUID]) -> dict[uuid.UUID, tuple[uuid.UUID, str]]:
    """The public id and public name of those who are in search. Never an account name."""
    query = select(DiscoveryProfile).where(DiscoveryProfile.user_id.in_(ids))
    return {row.user_id: (row.public_id, row.public_name) for row in session.scalars(query)}
