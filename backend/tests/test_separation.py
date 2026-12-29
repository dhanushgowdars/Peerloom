"""Database rules of the complete scope: pairs stay private, and guest copies stay apart."""

import uuid
from typing import Any

import pytest
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.erasure import OWNED, POINTING
from app.models import Base

REPORT = {"reason": "spam", "evidence": "{}", "status": "open"}


def add(db: Session, table: str, **values: Any) -> str:
    id_ = str(uuid.uuid4())
    values = {"id": id_, **values}
    names = ", ".join(values)
    db.execute(text(f"INSERT INTO {table} ({names}) VALUES (:{', :'.join(values)})"), values)
    return id_


def user(db: Session, sandbox: str | None = None) -> str:
    email = f"{uuid.uuid4()}@example.com"
    return add(db, "users", display_name="A", email=email, time_zone="UTC", sandbox_id=sandbox)


def space(db: Session, kind: str = "group", sandbox: str | None = None) -> str:
    return add(db, "spaces", name="S", time_zone="UTC", kind=kind, sandbox_id=sandbox)


def member(db: Session, space_id: str, user_id: str, role: str = "member") -> str:
    return add(
        db, "memberships", space_id=space_id, user_id=user_id, role=role, status="active",
        weekly_limit=3,
    )  # fmt: skip


def sandbox(db: Session) -> str:
    return add(db, "sandboxes", scenario="x", variant=0, profile="{}", expires_at="2030-01-01")


def test_a_pair_has_two_people_and_no_organiser(db: Session) -> None:
    pair = space(db, "pair")
    member(db, pair, user(db))
    member(db, pair, user(db))
    for role, message in (("member", "two people"), ("organiser", "no organiser")):
        with pytest.raises(IntegrityError, match=message), db.begin_nested():
            member(db, pair, user(db), role)


def test_leaving_a_pair_does_not_make_room(db: Session) -> None:
    pair = space(db, "pair")
    first = member(db, pair, user(db))
    member(db, pair, user(db))
    db.execute(
        text("UPDATE memberships SET status = 'left', ended_at = now() WHERE id = :id"),
        {"id": first},
    )
    with pytest.raises(IntegrityError, match="two people"), db.begin_nested():
        member(db, pair, user(db))


def test_guest_copies_never_mix(db: Session) -> None:
    one, two = sandbox(db), sandbox(db)
    member(db, space(db, sandbox=one), user(db, one))
    for a, b in ((one, two), (one, None), (None, two)):
        with pytest.raises(IntegrityError, match="separate"), db.begin_nested():
            member(db, space(db, sandbox=a), user(db, b))
        with pytest.raises(IntegrityError, match="separate"), db.begin_nested():
            add(db, "blocks", blocker_id=user(db, a), blocked_id=user(db, b))
        with pytest.raises(IntegrityError, match="separate"), db.begin_nested():
            add(db, "reports", reporter_id=user(db, a), reported_id=user(db, b), **REPORT)


def test_deleting_a_guest_copy_leaves_nothing_of_it(db: Session) -> None:
    before = {t: db.scalar(text(f"SELECT count(*) FROM {t}")) for t in ("users", "spaces")}
    one = sandbox(db)
    member(db, space(db, sandbox=one), user(db, one))
    db.execute(text("DELETE FROM sandboxes"))
    after = {t: db.scalar(text(f"SELECT count(*) FROM {t}")) for t in ("users", "spaces")}
    assert after == before
    assert db.scalar(text("SELECT count(*) FROM memberships")) == 0


def test_deletion_knows_every_table_about_a_person() -> None:
    """Criterion C32. A new table that points to a person must be added to app/erasure.py."""
    pointing = {
        (table.name, key.parent.name)
        for table in Base.metadata.tables.values()
        for key in table.foreign_keys
        if key.column.table.name == "users"
    }
    known = {(c.class_.__tablename__, c.key) for c in (*OWNED, *POINTING)}
    kept = {
        ("memberships", "user_id"),  # Ended, and "Former member" for the others
        ("bookings", "user_id"),
        ("invites", "created_by"),
        ("events", "actor_id"),
        ("reports", "reported_id"),  # Until the report is old. See docs/SECURITY.md.
    }
    by_accounts = {
        ("idempotency_keys", "user_id"),
        ("user_sessions", "user_id"),
        ("known_devices", "user_id"),
    }
    assert pointing == known | kept | by_accounts
