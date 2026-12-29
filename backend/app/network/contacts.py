"""Asking someone in discovery to connect, and the private pair that agreeing makes."""

import uuid
from datetime import datetime, timedelta
from typing import Any

from sqlalchemy import ColumnElement, and_, func, or_, select, update
from sqlalchemy.orm import Session, joinedload

from app import clock
from app.accounts import service as accounts
from app.accounts.models import Membership
from app.accounts.service import Account
from app.activity.service import after_event
from app.errors import Problem, not_found
from app.events.service import record
from app.network import service
from app.network.models import Contact, ContactKind, ContactStatus, DiscoveryProfile, DiscoverySkill
from app.profiles import service as profiles

EXPIRES_AFTER = timedelta(days=7)
NEW_ACCOUNT_WAITS = timedelta(hours=24)
AGAIN_AFTER = timedelta(days=90)
A_DAY, A_MONTH = 5, 20
MAX_WAITING = 5
MAX_RECEIVED = 20
MAX_PAIRS = 20
LISTED = 100


def status_now(row: Contact) -> ContactStatus:
    """The true status. Expiry is stored only when the two people are locked anyway."""
    if row.status == "pending" and row.expires_at <= clock.now():
        return "expired"
    return row.status


def _note(session: Session, row: Contact, what: str, actor: Account) -> None:
    type_ = f"contact.{what}"
    if actor.sandbox_id is None or row.space_id:
        record(session, type_, actor_id=actor.id, subject_id=row.id, space_id=row.space_id)
    else:
        # History outside a space can never be deleted, but a guest's copy must be. So only the
        # notification is made.
        after_event(session, type_, actor_id=actor.id, subject_id=row.id, space_id=None)


def people_of(session: Session, contact_id: uuid.UUID) -> tuple[uuid.UUID, uuid.UUID] | None:
    """The accounts of the sender and the recipient, for notifications."""
    c = Contact
    row = session.execute(select(c.sender_id, c.recipient_id).where(c.id == contact_id)).first()
    return (row.sender_id, row.recipient_id) if row else None


# --- Finding ----------------------------------------------------------------------------


def _between(user_id: uuid.UUID, other_id: uuid.UUID) -> ColumnElement[bool]:
    c = Contact
    return or_(
        and_(c.sender_id == user_id, c.recipient_id == other_id),
        and_(c.sender_id == other_id, c.recipient_id == user_id),
    )


def list_contacts(
    session: Session, user_id: uuid.UUID, other_id: uuid.UUID | None = None
) -> list[Contact]:
    """What was sent and received, with the newest first. Optionally with one person only."""
    c = Contact
    mine = or_(c.sender_id == user_id, c.recipient_id == user_id)
    query = (
        select(c)
        .where(_between(user_id, other_id) if other_id else mine)
        .options(joinedload(c.skill))
        .order_by(c.created_at.desc(), c.id)
        .limit(LISTED)
    )
    return list(session.scalars(query.execution_options(populate_existing=True)))


def current(session: Session, user_id: uuid.UUID, other_id: uuid.UUID) -> Contact | None:
    """The latest contact between two people that is waiting or was accepted."""
    rows = list_contacts(session, user_id, other_id)
    return next((row for row in rows if status_now(row) in {"pending", "accepted"}), None)


def get_contact(session: Session, user_id: uuid.UUID, contact_id: uuid.UUID) -> Contact:
    c = Contact
    row = session.scalar(
        select(c)
        .where(c.id == contact_id, or_(c.sender_id == user_id, c.recipient_id == user_id))
        .options(joinedload(c.skill))
        .execution_options(populate_existing=True)
    )
    if row is None:
        raise not_found()
    return row


# --- Asking -----------------------------------------------------------------------------


def _check_connected(
    session: Session, user_id: uuid.UUID, other_id: uuid.UUID, since: datetime | None = None
) -> None:
    """`since` is when the other person's public profile was made."""
    for mine, theirs in accounts.list_pairs(session, user_id):
        if theirs.user_id == other_id and theirs.status == "active":
            if since and mine.space.created_at < since:
                raise _refused()  # They came back under a new name. Do not say who it is.
            raise Problem(409, "already_connected", "You are already connected")


def _check_offer(
    session: Session, sender: uuid.UUID, recipient: uuid.UUID, skill: uuid.UUID, kind: ContactKind
) -> None:
    """What the set sentence says must be true of what both have published."""
    d = DiscoverySkill
    rows = {
        (row.user_id, row.direction): row
        for row in session.scalars(
            select(d).where(d.user_id.in_([sender, recipient]), d.skill_id == skill)
        )
    }
    if kind == "learn_from":
        good = (recipient, "teach") in rows
    elif kind == "teach":
        good = (sender, "teach") in rows and (recipient, "learn") in rows
    else:
        learners = [rows.get((id_, "learn")) for id_ in (sender, recipient)]
        good = all(row is not None and row.study_together for row in learners)
    if not good:
        raise Problem(409, "not_offered", "This is not in what you have both published")


def _count(session: Session, *rules: Any) -> int:
    return session.scalar(select(func.count()).select_from(Contact).where(*rules)) or 0


def _refused() -> Problem:
    """For every reason that lies with the other person. It never says which."""
    return Problem(409, "not_taking_contacts", "This person cannot take new contacts now")


def send(
    session: Session, user: Account, to: uuid.UUID, skill_id: uuid.UUID, kind: ContactKind
) -> Contact:
    service.require_profile(session, user)
    other_id = service.find_public(session, user, to).user_id
    if other_id == user.id:
        raise Problem(422, "not_yourself", "Choose someone else")
    people = accounts.lock_accounts(session, {user.id, other_id})
    if user.id not in people:
        raise Problem(401, "not_signed_in", "Sign in to continue")
    # Read everything again, because it may have changed before the lock.
    service.require_profile(session, user)
    profile = service.find_public(session, user, to)
    c, now = Contact, clock.now()
    both = _between(user.id, other_id)
    session.execute(
        update(c).where(both, c.status == "pending", c.expires_at <= now).values(status="expired")
    )
    waiting = session.scalar(select(c.sender_id).where(both, c.status == "pending"))
    if waiting == user.id:
        raise Problem(409, "already_asked", "You are already waiting for an answer")
    if waiting:
        raise Problem(409, "they_asked_first", "This person has asked you. Answer them instead.")
    _check_connected(session, user.id, other_id, profile.created_at)
    _check_offer(session, user.id, other_id, skill_id, kind)
    _check_again(session, user.id, profile)
    _check_mine(session, people[user.id])
    received = c.recipient_id == other_id, c.status == "pending", c.expires_at > now
    if _count(session, *received) >= MAX_RECEIVED:
        raise _refused()
    row = Contact(
        sender_id=user.id,
        recipient_id=other_id,
        skill_id=skill_id,
        kind=kind,
        status="pending",
        created_at=now,
        expires_at=now + EXPIRES_AFTER,
    )
    session.add(row)
    session.flush()
    _note(session, row, "sent", user)
    return get_contact(session, user.id, row.id)


def _check_mine(session: Session, user: Account) -> None:
    """What the sender must wait for. Exact, because the sender is locked."""
    c, now = Contact, clock.now()
    if user.sandbox_id is None and user.created_at > now - NEW_ACCOUNT_WAITS:
        raise Problem(403, "account_too_new", "You can connect with people a day after joining")
    mine = c.sender_id == user.id
    for most, days in ((A_DAY, 1), (A_MONTH, 30)):
        if _count(session, mine, c.created_at > now - timedelta(days=days)) >= most:
            raise Problem(429, "too_many_attempts", "You have asked many people. Try again later.")
    if _count(session, mine, c.status == "pending", c.expires_at > now) >= MAX_WAITING:
        raise Problem(409, "too_many_contacts", "Wait for an answer, or withdraw a contact")
    _check_room(session, user.id)


def _check_room(session: Session, user_id: uuid.UUID) -> None:
    if accounts.count_pairs(session, user_id) >= MAX_PAIRS:
        raise Problem(409, "too_many_pairs", "End a connection before starting another")


def _check_again(session: Session, user_id: uuid.UUID, profile: DiscoveryProfile) -> None:
    c = Contact
    query = select(func.max(c.created_at)).where(
        c.sender_id == user_id, c.recipient_id == profile.user_id
    )
    last = session.scalar(query)
    if last is None or last <= clock.now() - AGAIN_AFTER:
        return
    if last < profile.created_at:
        # They left and came back under a new id. Saying more would show that it is them.
        raise _refused()
    raise Problem(409, "asked_before", "You can ask the same person again after 90 days")


# --- Answering --------------------------------------------------------------------------


def _open(
    session: Session, user: Account, contact_id: uuid.UUID, *, as_sender: bool = False
) -> tuple[Contact, dict[uuid.UUID, Account]]:
    """Lock both people, read the contact again, and check that this answer is allowed."""
    row = get_contact(session, user.id, contact_id)
    people = accounts.lock_accounts(session, {row.sender_id, row.recipient_id})
    if user.id not in people:
        raise Problem(401, "not_signed_in", "Sign in to continue")
    row = get_contact(session, user.id, contact_id)
    if (row.sender_id == user.id) != as_sender:
        who = "sent it" if as_sender else "was asked"
        raise Problem(403, "not_allowed", f"Only the person who {who} can do this")
    status = status_now(row)
    if status == "expired":
        raise Problem(409, "expired", "This has expired. Send a new one.")
    if status != "pending":
        raise Problem(409, f"already_{status}", f"This was already {status}")
    return row, people


def _settle(session: Session, row: Contact, to: ContactStatus, actor: Account) -> None:
    row.status, row.answered_at = to, clock.now()
    session.flush()
    _note(session, row, to, actor)


def decline(session: Session, user: Account, contact_id: uuid.UUID) -> Contact:
    row, _ = _open(session, user, contact_id)
    _settle(session, row, "declined", user)
    return row


def withdraw(session: Session, user: Account, contact_id: uuid.UUID) -> Contact:
    row, _ = _open(session, user, contact_id, as_sender=True)
    _settle(session, row, "withdrawn", user)
    return row


def accept(session: Session, user: Account, contact_id: uuid.UUID) -> Contact:
    """Agree, and make the private pair. Both people stay locked until it is saved."""
    row, people = _open(session, user, contact_id)
    # A block, a deletion or switching off closes contacts, so these only guard against a fault.
    if (
        row.sender_id not in people
        or row.sender_id in service.hidden_from(session, user.id, "discovery")
        or service.find_profile(session, row.sender_id) is None
        or service.find_profile(session, user.id) is None
    ):
        raise not_found()
    if row.sender_id in service.hidden_from(session, user.id, "community"):
        raise _refused()  # One of them blocked the other elsewhere, without knowing who this is.
    _check_connected(session, user.id, row.sender_id)
    _check_offer(session, row.sender_id, user.id, row.skill_id, row.kind)
    _check_room(session, user.id)
    if accounts.count_pairs(session, row.sender_id) >= MAX_PAIRS:
        raise _refused()
    pair = accounts.create_pair(session, people[user.id], people[row.sender_id])
    for member in pair:
        _copy_skills(session, member)
    # Both together, because the database refuses a pair on a contact that is not accepted.
    row.status, row.space_id = "accepted", pair[0].space_id
    _settle(session, row, "accepted", user)
    return row


def _copy_skills(session: Session, member: Membership) -> None:
    """Only what was published. Goals and exact free time are never copied."""
    for row in service.list_skills(session, member.user_id):
        profiles.add_my_skill(
            session,
            member,
            skill_id=row.skill_id,
            direction=row.direction,
            level=row.level,
            target_level=row.target_level,
            open_to_requests=True,
            study_together=row.study_together,
        )
