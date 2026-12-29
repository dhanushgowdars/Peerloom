"""Blocking and reporting. Nobody is ever told that they were blocked or reported."""

import uuid
from collections.abc import Callable
from datetime import timedelta
from functools import partial
from typing import Any

from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app import clock
from app.accounts import service as accounts
from app.accounts.leaving import leave
from app.accounts.models import Membership
from app.accounts.service import Account
from app.errors import Problem, not_found
from app.network import contacts, service
from app.network.models import Block, Report
from app.sessions import asking
from app.sessions import service as sessions

KEPT_FOR = timedelta(days=90)
MOST_EVIDENCE = 50
MOST_READ = 500


def find_target(
    session: Session,
    user: Account,
    *,
    space_id: uuid.UUID | None,
    membership_id: uuid.UUID | None,
    public_id: uuid.UUID | None,
    to_report: bool = False,
) -> tuple[uuid.UUID, str, Membership | None]:
    """Someone this person can see: the account, the name they see, and my own membership."""
    me = None
    if space_id and membership_id:
        me = accounts.find_membership(session, user.id, space_id)
        person = accounts.find_person(session, me, membership_id)
        id_, name = person.user_id, person.user.display_name
    elif public_id:
        profile = service.find_public(session, user, public_id, blocked_by_me=to_report)
        id_, name = profile.user_id, profile.public_name
    else:
        raise not_found()
    if id_ == user.id:
        raise Problem(422, "not_yourself", "Choose someone else")
    return id_, name, me


# --- Blocking ---------------------------------------------------------------------------


def block(
    session: Session, user: Account, other_id: uuid.UUID, seen_name: str, *, in_discovery: bool
) -> None:
    """Hide two people from each other, close what waits between them and end their pair.

    I leave the pair, so the other person sees exactly what they would see if I had only left.

    It works only where it was done, unless I know both names of the other person because we
    were in a pair. Otherwise I could find out who is behind a public name.
    """
    known = _knows_both(session, user.id, other_id, in_discovery)
    if known:
        _end_pairs(session, user.id, other_id)
    people = accounts.lock_accounts(session, {user.id, other_id}, also_suspended=True)
    if user.id not in people:
        raise Problem(401, "not_signed_in", "Sign in to continue")
    # A pair may have been made before the lock. After it, nobody can make one.
    if known := _knows_both(session, user.id, other_id, in_discovery):
        _end_pairs(session, user.id, other_id)
    if other_id not in people:
        return  # They have just deleted their account.
    if known or in_discovery:
        service.close_waiting(session, user.id, other_id)
    session.execute(
        insert(Block)
        .values(
            id=uuid.uuid4(),
            blocker_id=user.id,
            blocked_id=other_id,
            seen_name=seen_name,
            place="everywhere" if known else "discovery" if in_discovery else "community",
            created_at=clock.now(),
        )
        .on_conflict_do_nothing(index_elements=["blocker_id", "blocked_id", "place"])
    )


def _knows_both(
    session: Session, user_id: uuid.UUID, other_id: uuid.UUID, in_discovery: bool
) -> bool:
    pairs = accounts.list_pairs(session, user_id, also_left=True)
    since = [mine.space.created_at for mine, theirs in pairs if theirs.user_id == other_id]
    if not in_discovery:
        return bool(since)
    # They may have come back under a new name, which I do not know.
    profile = service.find_profile(session, other_id)
    return bool(since) and profile is not None and profile.created_at <= max(since)


def _end_pairs(session: Session, user_id: uuid.UUID, other_id: uuid.UUID) -> None:
    for mine, theirs in accounts.list_pairs(session, user_id):
        if theirs.user_id == other_id and theirs.status == "active":
            try:
                leave(session, mine, mine.id)
            except Problem as problem:
                if problem.status != 404:  # Otherwise I left it a moment ago.
                    raise


def list_blocks(session: Session, user_id: uuid.UUID) -> list[Block]:
    query = select(Block).where(Block.blocker_id == user_id)
    return list(session.scalars(query.order_by(Block.created_at.desc(), Block.id)))


def unblock(session: Session, user_id: uuid.UUID, block_id: uuid.UUID) -> None:
    """Only makes both visible again. The pair and the contacts stay closed."""
    query = delete(Block).where(Block.id == block_id, Block.blocker_id == user_id)
    if session.scalar(query.returning(Block.id)) is None:
        raise not_found()


# --- Reporting --------------------------------------------------------------------------


def report(
    session: Session,
    user: Account,
    other_id: uuid.UUID,
    name: str,
    me: Membership | None,
    *,
    reason: str,
    detail: str | None,
) -> None:
    """Keep a copy of what the reporter can see now, because leaving deletes messages."""
    # From discovery, the only places that both are known to share are their pairs.
    places = [me] if me else [
        mine for mine, theirs in accounts.list_pairs(session, user.id)
        if theirs.user_id == other_id
    ]  # fmt: skip
    evidence: dict[str, Any] = {"name": name, "requests": [], "sessions": []}
    for place in places:
        for key, rows in _evidence(session, place, other_id).items():
            evidence[key] += rows
    evidence["contacts"] = [
        {
            "sent_by_them": row.sender_id == other_id,
            "skill": row.skill.name,
            "kind": row.kind,
            "status": contacts.status_now(row),
            "sent_at": row.created_at.isoformat(),
        }
        for row in contacts.list_contacts(session, user.id, other_id)
        # A contact through discovery must not tie a member to a public name.
        if me is None or row.space_id == me.space_id
    ]
    session.add(
        Report(
            reporter_id=user.id, reported_id=other_id, reason=reason, detail=detail,
            evidence=evidence, status="open", created_at=clock.now(),
        )
    )  # fmt: skip
    session.flush()


def _evidence(
    session: Session, me: Membership, other_id: uuid.UUID
) -> dict[str, list[dict[str, Any]]]:
    """Requests and sessions between two people, read through the reporter's own access."""
    their_id = accounts.find_membership_id(session, other_id, me.space_id)
    if their_id is None:
        return {}
    found: dict[str, list[dict[str, Any]]] = {"requests": [], "sessions": []}
    for row in _all(partial(asking.list_requests, session, me, "all", 100)):
        if their_id in (row.sender_id, row.recipient_id):
            theirs = row.sender_id == their_id
            found["requests"].append(
                {
                    "sent_by_them": theirs,
                    "skill": row.skill.name,
                    "status": asking.status_now(row),
                    "starts_at": row.starts_at.isoformat(),
                    # The reporter's own words are left out, so that deleting their account
                    # leaves none behind.
                    "message": row.message if theirs else None,
                }
            )
    for when in ("upcoming", "past"):
        read = partial(sessions.list_sessions, session, me, when, 100)
        for item in _all(read):
            if their_id == item.teacher_id or their_id in {s.learner_id for s in item.seats}:
                found["sessions"].append(
                    {
                        "skill": item.skill.name,
                        "status": sessions.status_now(item),
                        "starts_at": item.starts_at.isoformat(),
                        "agenda": item.agenda,
                        "notes": item.notes,
                        "meeting_link": item.meeting_link,
                    }
                )
    return {key: rows[:MOST_EVIDENCE] for key, rows in found.items()}


def _all(read: Callable[[str | None], tuple[list[Any], str | None]]) -> list[Any]:
    rows, cursor = read(None)
    while cursor and len(rows) < MOST_READ:
        more, cursor = read(cursor)
        rows += more
    return rows


# --- For the person who runs the service ------------------------------------------------


def forget_old_reports(session: Session) -> int:
    old = Report.status == "resolved", Report.resolved_at <= clock.now() - KEPT_FOR
    return len(session.scalars(delete(Report).where(*old).returning(Report.id)).all())


def list_reports(session: Session) -> list[Report]:
    query = select(Report).where(Report.status == "open")
    return list(session.scalars(query.order_by(Report.created_at, Report.id)))


def resolve_report(session: Session, report_id: uuid.UUID) -> None:
    row = session.get(Report, report_id, with_for_update=True)
    if row is None:
        raise not_found()
    if row.status == "open":
        row.status, row.resolved_at = "resolved", clock.now()
