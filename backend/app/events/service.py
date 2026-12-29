import uuid
from datetime import datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.events.models import Event


def record(
    session: Session,
    type_: str,
    *,
    actor_id: uuid.UUID | None,
    subject_id: uuid.UUID,
    space_id: uuid.UUID | None = None,
) -> None:
    """Add an event to the caller's transaction, so that both are saved or neither is.

    An event outside a space can never be deleted. So none is stored for guests and sample
    people, who must be: their copy could not be removed. What follows from it still happens.
    """
    # Imported here because these read from modules that record events themselves.
    from app.accounts import service as accounts
    from app.activity import service as activity

    if space_id or actor_id is None or not accounts.is_temporary(session, actor_id):
        session.add(Event(space_id=space_id, actor_id=actor_id, type=type_, subject_id=subject_id))
    activity.after_event(
        session, type_, actor_id=actor_id, subject_id=subject_id, space_id=space_id
    )


def actors_of(
    session: Session, subjects: set[uuid.UUID]
) -> dict[tuple[uuid.UUID, datetime], uuid.UUID]:
    """Who did something to each subject, by the moment at which it was recorded."""
    query = select(Event.subject_id, Event.created_at, Event.actor_id).where(
        Event.subject_id.in_(subjects), Event.actor_id.is_not(None)
    )
    return {(subject, at): actor for subject, at, actor in session.execute(query) if actor}
