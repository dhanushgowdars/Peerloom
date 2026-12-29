"""What people say about themselves."""

import uuid

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.about.models import LearnerProfile


def has_languages(session: Session, user_id: uuid.UUID) -> bool:
    query = select(LearnerProfile.user_id).where(
        LearnerProfile.user_id == user_id, func.jsonb_array_length(LearnerProfile.languages) > 0
    )
    return session.scalar(query) is not None
