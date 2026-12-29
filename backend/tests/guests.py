"""Steps that the guest tests share."""

import inspect
from collections.abc import Callable
from datetime import timedelta
from importlib.util import find_spec
from typing import Any

import pytest
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import deps, ratelimit
from app.accounts import service as accounts
from app.accounts.models import User
from app.guests import service
from app.models import Base
from tests.conftest import Person

ZONE = "Asia/Kolkata"
CODES = ("beginner", "mentor", "exchange", "two_beginners", "international", "helper")

# Parts that others build at the same time. These tests switch themselves on when they arrive.
needs_open_check = pytest.mark.skipif(
    "count_change" not in inspect.getsource(deps),
    reason="needs wp/network: app/deps.py must call guests.service.count_change",
)
needs_contacts = pytest.mark.skipif(
    find_spec("app.network.contacts") is None,
    reason="needs wp/network: app/network/contacts.py",
)
needs_invites = pytest.mark.skipif(
    "sandbox_id" not in inspect.getsource(accounts.accept_invite),
    reason="needs wp/network: accept_invite must refuse another sandbox",
)


def has_route(app: Any, path: str) -> bool:
    return f"/api/v1{path}" in app.openapi()["paths"]


def check_open(monkeypatch: pytest.MonkeyPatch) -> None:
    """Expired guests are signed out by app/deps.py. Until it does so, stand in for it."""
    if "still_open" in inspect.getsource(deps):
        return
    find = accounts.find_session_user

    def find_open(session: Session, token: str) -> User | None:
        user = find(session, token)
        return user if user and service.still_open(session, user) else None

    monkeypatch.setattr(accounts, "find_session_user", find_open)


def no_limits(monkeypatch: pytest.MonkeyPatch) -> None:
    for name in ("guest_address", "guest_reset_address", "discovery_search", "discovery_view"):
        monkeypatch.setitem(ratelimit.LIMITS, name, (10_000, timedelta(hours=1)))


def profile(person: Person, scenario: str = "beginner", variant: int = 0, zone: str = ZONE) -> Any:
    query = {"scenario": scenario, "variant": variant, "time_zone": zone}
    response = person.get("/demo/profile", params=query)
    assert response.status_code == 200, response.text
    return response.json()


def enter(
    visitor: Callable[[], Person], scenario: str = "beginner", variant: int = 0, **changes: Any
) -> Person:
    person = visitor()
    response = person.post("/auth/guest", {**profile(person, scenario, variant), **changes})
    assert response.status_code == 201, response.text
    remember(person, response.json())
    return person


def remember(person: Person, entered: Any) -> None:
    person.csrf = entered["csrf_token"]
    person.ids = {
        "space": f"/spaces/{entered['space_id']}",
        "partner": entered["partner"]["id"],
        "name": entered["partner"]["display_name"],
        "user": entered["user"]["id"],
    }


def count_rows(db: Session) -> dict[str, int]:
    """How many rows each table has. Counters of attempts are not about anyone in particular."""
    db.rollback()
    return {
        table.name: db.scalar(select(func.count()).select_from(table)) or 0
        for table in Base.metadata.sorted_tables
        if table.name != "rate_limits"
    }
