"""Criterion 2.8: a space of 500 members, through the API, with PostgreSQL."""

import time
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import insert, update
from sqlalchemy.dialects.postgresql import Range

from app import security
from app.about.lists import INTERESTS
from app.models import (
    Availability,
    Booking,
    Goal,
    LearnerProfile,
    LearningSession,
    Membership,
    MemberSkill,
    Seat,
    SessionRequest,
    Space,
    User,
    UserSession,
)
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


@pytest.fixture
def described(app: FastAPI, tokens: list[tuple[uuid.UUID, str]]) -> None:
    """Everyone has a study profile, and would learn everything on their list with someone."""
    codes = ["en", "hi", "kn", "ta", "te", "ml", "mr", "bn"]
    interests = sorted(INTERESTS)
    people = list(make_space("balanced", 500, 0).members.values())
    rows = [
        {
            "user_id": m.id, "department": ["cse", "ise", "ece"][n % 3],
            "languages": [
                {"code": codes[(n + k * 3) % 8], "comfort": ["fluent", "conversational"][k % 2]}
                for k in range(3)
            ],
            "interests": [interests[(n * 5 + k) % len(interests)] for k in range(5)],
            "study_styles": [], "only_shared_language": False, "show_in_communities": True,
        }
        for n, m in enumerate(people)
    ]  # fmt: skip
    with app.state.session_factory.begin() as db:
        db.execute(insert(LearnerProfile), rows)
        db.execute(
            update(MemberSkill).where(MemberSkill.direction == "learn").values(study_together=True)
        )


@pytest.mark.parametrize("relationship", ["any", "together"])
def test_learning_together_is_fast_in_a_large_space(
    app: FastAPI,
    tokens: list[tuple[uuid.UUID, str]],
    described: None,
    relationship: str,
    capsys: pytest.CaptureFixture[str],
) -> None:
    """Threshold T8."""
    path = f"suggestions?relationship={relationship}&limit=100"
    test_a_large_space_is_fast(app, tokens, path, 300, capsys)


@pytest.fixture
def booked(app: FastAPI, tokens: list[tuple[uuid.UUID, str]]) -> list[tuple[str, str]]:
    """Give the same space 1,000 coming sessions. Each person asking has also just lost one."""
    space = tokens[0][0]
    people = list(make_space("balanced", 500, 0).members.values())
    start = datetime.now(UTC).replace(minute=0, second=0, microsecond=0) + timedelta(hours=1)
    rows: list[tuple[Any, ...]] = []
    for n in range(1000):
        teacher, learner = people[n % 500], people[(n * 7 + 3) % 500]
        if teacher is not learner:
            # Everyone's own sessions are far enough apart never to overlap.
            at = start + timedelta(hours=2 * (n // 500) * 24 + (n % 160))
            rows.append((teacher, learner, at, "confirmed", sorted(teacher.teaches)[0]))
    asking = people[: len(tokens)]
    for me in asking:
        wanted = sorted(me.learns)[0]
        teacher = next(p for p in people[::-1] if wanted in p.teaches and p is not me)
        rows.append((teacher, me, start + timedelta(hours=60), "cancelled", wanted))
    listed = [skill_id(name) for names in NAMES.values() for name in names]
    real = dict(zip(SKILLS, listed, strict=False))
    data: dict[Any, list[dict[str, Any]]] = {
        t: [] for t in (SessionRequest, LearningSession, Seat, Booking)
    }
    lost: dict[uuid.UUID, uuid.UUID] = {}
    busy: set[tuple[uuid.UUID, datetime]] = set()
    for teacher, learner, at, status, taught in rows:
        if {(teacher.id, at), (learner.id, at)} & busy and status == "confirmed":
            continue
        busy |= {(teacher.id, at), (learner.id, at)}
        asked, made = uuid.uuid4(), uuid.uuid4()
        when = {"starts_at": at, "ends_at": at + timedelta(hours=1)}
        common = {"space_id": space, "teacher_id": teacher.id, "skill_id": real[taught], **when}
        data[SessionRequest].append(
            {
                "id": asked, "sender_id": learner.id, "recipient_id": teacher.id,
                "expires_at": at, "status": "accepted", **common,
            }
        )  # fmt: skip
        data[LearningSession].append({"id": made, "request_id": asked, "status": status, **common})
        going = status == "confirmed"
        seat = {"session_id": made, "learner_id": learner.id}
        data[Seat].append({**seat, "status": "active" if going else "released"})
        for person in (teacher, learner):
            row = {"user_id": person.id, "session_id": made, "during": Range(*when.values())}
            data[Booking].append({**row, "status": "active" if going else "released"})
        if not going:
            lost[learner.id] = made
    with app.state.session_factory.begin() as db:
        for table, values in data.items():
            db.execute(insert(table), values)
    return [(str(lost[me.id]), token) for me, (_, token) in zip(asking, tokens, strict=True)]


@pytest.mark.parametrize(
    ("path", "limit_ms"),
    [
        ("suggestions", 300),
        ("graph?limit=100", 500),
        ("sessions/{lost}/replacements", 500),
    ],
)
def test_a_large_space_with_many_sessions_is_fast(
    app: FastAPI,
    tokens: list[tuple[uuid.UUID, str]],
    booked: list[tuple[str, str]],
    path: str,
    limit_ms: int,
    capsys: pytest.CaptureFixture[str],
) -> None:
    client = TestClient(app)
    times, shown = [], 0
    for lost, token in booked:
        cookies = {"Cookie": f"peerloom_session={token}"}
        address = f"{API}/spaces/{tokens[0][0]}/{path.format(lost=lost)}"
        start = time.perf_counter()
        response = client.get(address, headers=cookies)
        times.append((time.perf_counter() - start) * 1000)
        assert response.status_code == 200, response.text
        shown += len(response.json().get("items", response.json().get("people", [])))
    assert shown
    times.sort()
    p50, p95 = times[len(times) // 2], times[int(len(times) * 0.95) - 1]
    with capsys.disabled():
        print(f"\nWith 1,000 sessions, {path}: median {p50:.0f} ms, 95% under {p95:.0f} ms")
    assert p95 < limit_ms
