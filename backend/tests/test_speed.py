"""Criterion 2.8: a space of 500 members, through the API, with PostgreSQL."""

import time
import uuid
from datetime import UTC, datetime, timedelta

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import insert

from app import security
from app.models import Availability, Goal, Membership, MemberSkill, Space, User, UserSession
from benchmark.spaces import SKILLS, make_space
from seeds.skills import SKILLS as NAMES
from seeds.skills import skill_id
from tests.conftest import API

ASKING = 100


@pytest.fixture
def tokens(app: FastAPI) -> list[tuple[uuid.UUID, str]]:
    """Store the first 500-person benchmark space, and sign some of its members in."""
    listed = [skill_id(name) for names in NAMES.values() for name in names]
    real = dict(zip(SKILLS, listed, strict=False))
    people = list(make_space("balanced", 500, 0).members.values())
    space = uuid.uuid4()
    skills, slots, goals = [], [], []
    for m in people:
        for s, level in m.teaches.items():
            skills.append((m.id, real[s], "teach", level, None, s not in m.closed))
        for s, (level, target) in m.learns.items():
            skills.append((m.id, real[s], "learn", level, target, True))
        goals += [{"membership_id": m.id, "skill_id": real[s], "text": "G"} for s in m.goals]
        slots += [
            {
                "membership_id": m.id, "weekday": a // 1440, "start_minute": a % 1440,
                "end_minute": a % 1440 + b - a, "time_zone": "Asia/Kolkata",
            }
            for a, b in m.week
        ]  # fmt: skip
    columns = (
        "membership_id",
        "skill_id",
        "direction",
        "level",
        "target_level",
        "open_to_requests",
    )
    signed_in = [(space, security.new_session_token()) for _ in range(ASKING)]
    expires = datetime.now(UTC) + timedelta(days=1)
    with app.state.session_factory.begin() as db:
        db.execute(insert(Space), [{"id": space, "name": "Large", "time_zone": "Asia/Kolkata"}])
        db.execute(
            insert(User),
            [
                {"id": m.id, "display_name": f"P{n}", "email": f"{n}@x.example", "time_zone": "UTC"}
                for n, m in enumerate(people)
            ],
        )
        db.execute(
            insert(Membership),
            [
                {"id": m.id, "user_id": m.id, "space_id": space, "weekly_limit": m.weekly_limit}
                for m in people
            ],
        )
        db.execute(insert(MemberSkill), [dict(zip(columns, row, strict=True)) for row in skills])
        db.execute(insert(Availability), slots)
        db.execute(insert(Goal), goals)
        db.execute(
            insert(UserSession),
            [
                {
                    "user_id": m.id,
                    "token_hash": security.hash_token(token),
                    "expires_at": expires,
                }
                for m, (_, token) in zip(people, signed_in, strict=False)
            ],
        )
    return signed_in


@pytest.mark.parametrize(
    ("path", "limit_ms"),
    [
        ("suggestions", 300),
        ("suggestions?limit=100", 300),
        ("graph?limit=100", 500),
        ("graph?lens=help_others&limit=100", 500),
    ],
)
def test_a_large_space_is_fast(
    app: FastAPI,
    tokens: list[tuple[uuid.UUID, str]],
    path: str,
    limit_ms: int,
    capsys: pytest.CaptureFixture[str],
) -> None:
    client = TestClient(app)
    times = []
    for space, token in tokens:
        cookies = {"Cookie": f"peerloom_session={token}"}
        start = time.perf_counter()
        response = client.get(f"{API}/spaces/{space}/{path}", headers=cookies)
        times.append((time.perf_counter() - start) * 1000)
        assert response.status_code == 200
        assert response.json().get("items") or response.json()["people"] is not None
    times.sort()
    p50, p95 = times[len(times) // 2], times[int(len(times) * 0.95) - 1]
    with capsys.disabled():
        print(f"\n{path}: median {p50:.0f} ms, 95% under {p95:.0f} ms, slowest {times[-1]:.0f} ms")
    assert p95 < limit_ms
