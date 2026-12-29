"""Ending a membership, with everything in every module that depends on it."""

import uuid

from sqlalchemy.orm import Session

from app import idempotency
from app.accounts import service
from app.accounts.models import Membership
from app.discovery import service as discovery
from app.profiles import service as profiles
from app.sessions import asking
from app.sessions import service as sessions


def leave(
    session: Session, me: Membership, membership_id: uuid.UUID, *, may_close: bool = False
) -> None:
    leaver = service.end_membership(session, me, membership_id, may_close=may_close)
    asking.close_all(session, me, leaver)
    sessions.withdraw_from_all(session, me, leaver)
    idempotency.forget(session, leaver)
    profiles.delete_profile(session, membership_id)
    discovery.forget(session, membership_id)
