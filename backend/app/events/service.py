import uuid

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
    """Add an event to the caller's transaction, so that both are saved or neither is."""
    session.add(Event(space_id=space_id, actor_id=actor_id, type=type_, subject_id=subject_id))
