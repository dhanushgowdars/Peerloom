"""Deletes what a person has outside every space, when their account is deleted.

It is the one place that knows every module's personal tables. A test compares it with the
database, so a new table that points to a person cannot be forgotten.
"""

import uuid
from typing import Any

from sqlalchemy import delete, or_, select, update
from sqlalchemy.orm import InstrumentedAttribute, Session

from app.about.models import LearnerProfile
from app.activity.models import LearningLog, Notification, XpEvent
from app.network.models import Block, Contact, DiscoveryProfile, Report
from app.resources.models import ResourceMark
from app.videos.models import VideoMark

# Discovery skills go with the discovery profile.
OWNED = (
    LearnerProfile.user_id,
    DiscoveryProfile.user_id,
    Contact.sender_id,
    Contact.recipient_id,
    Block.blocker_id,
    Block.blocked_id,
    ResourceMark.user_id,
    VideoMark.user_id,
    LearningLog.user_id,
    XpEvent.user_id,
    Notification.user_id,
)
# Rows of other people that only point to this one
POINTING = (XpEvent.partner_id, Report.reporter_id)


def forget_person(session: Session, user_id: uuid.UUID) -> None:
    # The other person's notices about contacts that are about to be deleted
    contacts = select(Contact.id).where(
        or_(Contact.sender_id == user_id, Contact.recipient_id == user_id)
    )
    session.execute(delete(Notification).where(Notification.subject_id.in_(contacts)))
    column: InstrumentedAttribute[Any]
    for column in OWNED:
        session.execute(delete(column.class_).where(column == user_id))
    for column in POINTING:
        table = column.class_
        session.execute(update(table).where(column == user_id).values({column.key: None}))
