"""Changing or deleting an account, and protecting its sign-in."""

import uuid
from datetime import timedelta

from sqlalchemy import delete, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app import security
from app.accounts import service
from app.accounts.models import KnownDevice, Membership, User, UserSession
from app.errors import Problem, is_conflict_of
from app.events.service import record

DEVICE_DAYS = 180
MAX_DEVICES = 10
FORMER_NAME = "Former member"


# --- Known browsers ---------------------------------------------------------------------


def is_known_device(session: Session, email: str, token: str | None) -> bool:
    """Whether this browser has signed in to the account with this email before."""
    query = (
        select(KnownDevice.id)
        .join(User, User.id == KnownDevice.user_id)
        .where(KnownDevice.token_hash == security.hash_token(token or ""))
        .where(KnownDevice.expires_at > func.now(), func.lower(User.email) == email.lower())
    )
    return session.scalar(query) is not None


def remember_device(session: Session, user: User) -> str:
    """Remember this browser, and forget the oldest beyond the limit."""
    d = KnownDevice
    token = security.new_session_token()
    expires_at = session.scalar(select(func.now() + timedelta(days=DEVICE_DAYS)))
    kept = (
        select(d.id)
        .where(d.user_id == user.id, d.expires_at > func.now())
        .order_by(d.created_at.desc(), d.id)
        .limit(MAX_DEVICES - 1)
    )
    session.execute(delete(d).where(d.user_id == user.id, d.id.not_in(kept)))
    session.add(d(user_id=user.id, token_hash=security.hash_token(token), expires_at=expires_at))
    session.flush()
    return token


# --- Changes that need the current password ---------------------------------------------


def _refuse_sample(user: User) -> None:
    # Several visitors can share one, so nobody may change it or sign the others out.
    if user.is_sample:
        raise Problem(403, "sample_account", "Sample accounts cannot be changed")


def sign_out_everywhere(session: Session, user: User) -> None:
    _refuse_sample(user)
    service.lock_account(session, user)
    service.end_all_sessions(session, user)
    record(session, "user.signed_out_everywhere", actor_id=user.id, subject_id=user.id)


def _confirm(session: Session, user: User, password: str) -> None:
    """Lock the account, then check that this is really its owner."""
    _refuse_sample(user)
    service.lock_account(session, user)
    session.refresh(user)
    if not security.verify_password(user.password_hash, password):
        # Not 401, because the person is signed in and must not be sent to sign in again.
        raise Problem(403, "wrong_password", "The current password is not correct")


def change_password(session: Session, user: User, current: str, new: str) -> None:
    _confirm(session, user, current)
    if new.casefold() == user.email.casefold():
        raise Problem(422, "weak_password", "Your password cannot be your email address")
    user.password_hash = security.hash_password(new)
    session.flush()
    service.end_all_sessions(session, user)
    record(session, "user.password_changed", actor_id=user.id, subject_id=user.id)


def change_email(session: Session, user: User, current: str, email: str) -> None:
    _confirm(session, user, current)
    if current.casefold() == email.casefold():
        raise Problem(422, "weak_password", "Your password cannot be your email address")
    user.email = email
    try:
        session.flush()
    except IntegrityError as error:
        if is_conflict_of(error, "uq_users_email_lower"):
            raise Problem(409, "email_taken", "An account already uses this email") from error
        raise
    service.end_all_sessions(session, user)
    record(session, "user.email_changed", actor_id=user.id, subject_id=user.id)


def check_deletion(session: Session, user: User) -> None:
    """Refuse while other people depend on this person as their only organiser."""
    if spaces := service.only_organiser_of(session, user):
        raise Problem(
            409,
            "last_organiser",
            "Choose another organiser for these spaces first",
            spaces=[{"id": str(space.id), "name": space.name} for space in spaces],
        )


def check_password(session: Session, user: User, password: str) -> None:
    """Check without keeping a lock, because spaces must be locked before people."""
    _refuse_sample(user)
    if not security.verify_password(user.password_hash, password):
        raise Problem(403, "wrong_password", "The current password is not correct")


def my_memberships(session: Session, user: User) -> list[Membership]:
    """Always in the same order, so that two people deleting accounts cannot block each other."""
    return sorted(service.list_my_memberships(session, user.id), key=lambda m: m.space_id)


def erase(session: Session, user: User) -> None:
    """Remove everything that identifies someone who has just left every space.

    The row itself stays, because other people's past sessions and the history point to it.
    """
    query = select(User).where(User.id == user.id, User.deleted_at.is_(None)).with_for_update()
    locked = session.scalar(query.execution_options(populate_existing=True))
    if locked is None:
        raise Problem(401, "not_signed_in", "Sign in to continue")
    if my_memberships(session, user):  # They joined a space while this was running.
        raise Problem(409, "try_again", "Someone else was changing this. Try again.")
    user.display_name = FORMER_NAME
    user.email = f"{uuid.uuid4()}@deleted.invalid"
    user.password_hash = None
    user.time_zone = "UTC"
    user.deleted_at = session.scalar(select(func.now()))
    user.portrait = None
    service.forget_names(session, user)
    service.rename_pairs(session, user)
    for model in (UserSession, KnownDevice):
        session.execute(delete(model).where(model.user_id == user.id))
    record(session, "user.deleted", actor_id=user.id, subject_id=user.id)
