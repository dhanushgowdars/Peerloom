"""Learning log, XP, streaks, achievements, leaderboard and notifications."""

import uuid

from sqlalchemy.orm import Session


def after_event(
    session: Session,
    type_: str,
    *,
    actor_id: uuid.UUID | None,
    subject_id: uuid.UUID,
    space_id: uuid.UUID | None,
) -> None:
    """Called for everything that app/events records, in the same transaction.

    XP and notifications start here, so no other module needs to know about them.
    """
