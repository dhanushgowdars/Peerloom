"""Steps that the guest tests share."""

from collections.abc import Callable
from datetime import timedelta
from typing import Any

import pytest
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import ratelimit
from app.models import Base
from tests.conftest import Person

ZONE = "Asia/Kolkata"
CODES = ("beginner", "mentor", "exchange", "two_beginners", "international", "helper")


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
