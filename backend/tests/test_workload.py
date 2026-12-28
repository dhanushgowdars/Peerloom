"""Session counts reach the ranking, in the real application.

This checks the product, not whether spreading requests helps anyone. The benchmark's invented
week is played through the API, with real accounts, requests and bookings in PostgreSQL. The
choices must be those that the benchmark made with the engine alone.

PEERLOOM_WORKLOAD_SPACES sets how many spaces of each kind are played.
"""

import csv
import os
import random
import uuid
from collections import Counter
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import insert
from sqlalchemy.orm import Session

from app import security
from app.models import (
    Availability,
    Goal,
    Membership,
    MemberSkill,
    Skill,
    SkillLink,
    Space,
    User,
    UserSession,
)
from benchmark.run import with_session
from benchmark.spaces import RELATED, SKILLS, make_space
from engine.suggest import suggest
from tests.booking import AT, HOUR, book, cancel, limit, offers, ok, wants
from tests.conftest import Clock, NewPerson, Person, World, crowd

RESULTS = Path(__file__).parents[2] / "docs/evidence/phase-2/benchmark-v1/raw.csv"
SPACES = int(os.environ.get("PEERLOOM_WORKLOAD_SPACES", "2"))


@pytest.fixture(autouse=True)
def fixed(clock: Clock) -> None:
    pass


# --- What someone would see -------------------------------------------------------------


def first(person: Person, space: str) -> list[str]:
    items = ok(person.get(f"{space}/suggestions"))["items"]
    return [item["person"]["display_name"] for item in items]


def test_people_move_down_as_their_week_fills(
    world: World, new_person: NewPerson, db: Session, clock: Clock
) -> None:
    ana, bo, me, guest = crowd(world, new_person, "Ana", "Bo", "Me", "Guest")
    space = world.space
    wants(me, space, "SQL")
    for person in (ana, bo):
        offers(person, space, "SQL")
        limit(person, space, 2)
    favourite, other = first(me, space)
    teacher = {"Ana": ana, "Bo": bo}[favourite]

    made = book(guest, teacher, space)
    assert first(me, space) == [other, favourite]  # One session is enough to change the order.
    cancel(db, guest, space, made["id"])
    assert first(me, space) == [favourite, other]  # Cancelling gives the place back.

    book(guest, teacher, space)
    book(guest, teacher, space, AT + 2 * HOUR)
    assert first(me, space) == [other]  # Their week is full.
    clock.time = AT + 3 * HOUR
    assert first(me, space) == [favourite, other]  # Those sessions are over.
    book(guest, teacher, space, AT + timedelta(days=12))
    assert first(me, space) == [favourite, other]  # Too far ahead to matter yet
    clock.time = AT + timedelta(days=6)
    assert first(me, space) == [other, favourite]


def test_a_full_helper_is_explained(world: World, new_person: NewPerson) -> None:
    [ana, guest] = crowd(world, new_person, "Ana", "Guest")
    space, me = world.space, world.member
    wants(me, space, "SQL")
    offers(ana, space, "SQL")
    limit(ana, space, 1)
    book(guest, ana, space)
    answer = ok(me.get(f"{space}/suggestions"))
    assert answer["items"] == []
    assert answer["gaps"][0]["full"] == 1


def test_only_teaching_in_this_space_counts(world: World, new_person: NewPerson) -> None:
    ana, bo, me = crowd(world, new_person, "Ana", "Bo", "Me")
    space = world.space
    wants(me, space, "SQL")
    for person in (ana, bo):
        offers(person, space, "SQL")
    before = first(me, space)
    favourite = {"Ana": ana, "Bo": bo}[before[0]]
    offers(world.organiser, space, "Git")
    book(favourite, world.organiser, space, name="Git")  # Learning is not a load.
    assert first(me, space) == before


# --- The benchmark's week, through the API ----------------------------------------------


def store(app: FastAPI, condition: str, size: int, number: int) -> tuple[str, dict[Any, Person]]:
    """Put one invented space in the database, with the same ids, and sign everyone in."""
    people = list(make_space(condition, size, number).members.values())
    space = uuid.uuid4()
    rows: dict[Any, list[dict[str, Any]]] = {
        Skill: [{"id": s, "space_id": space, "name": f"S{s.int}", "area": "X"} for s in SKILLS],
        SkillLink: [{"skill_a_id": a, "skill_b_id": b, "kind": "related"} for a, b in RELATED],
        MemberSkill: [],
        Availability: [],
        Goal: [],
    }
    tokens = {m.id: security.new_session_token() for m in people}
    for m in people:
        for direction, skills in (("teach", m.teaches), ("learn", m.learns)):
            for s, level in skills.items():
                start, target = level if isinstance(level, tuple) else (level, None)
                rows[MemberSkill].append(
                    {
                        "membership_id": m.id,
                        "skill_id": s,
                        "direction": direction,
                        "level": start,
                        "target_level": target,
                        "open_to_requests": s not in m.closed,
                    }
                )
        rows[Goal] += [{"membership_id": m.id, "skill_id": s, "text": "G"} for s in m.goals]
        rows[Availability] += [
            {
                "membership_id": m.id,
                "weekday": a // 1440,
                "start_minute": a % 1440,
                "end_minute": a % 1440 + b - a,
                "time_zone": "UTC",
            }
            for a, b in m.week
        ]
    expires = datetime.now(UTC) + timedelta(days=1)
    with app.state.session_factory.begin() as db:
        db.execute(insert(Space), [{"id": space, "name": "B", "time_zone": "UTC"}])
        users = [
            {"id": m.id, "display_name": f"P{n}", "email": f"{n}@x.example", "time_zone": "UTC"}
            for n, m in enumerate(people)
        ]
        db.execute(insert(User), users)
        members = [
            {"id": m.id, "user_id": m.id, "space_id": space, "weekly_limit": m.weekly_limit}
            for m in people
        ]
        db.execute(insert(Membership), members)
        for table, values in rows.items():
            db.execute(insert(table), values)
        signed_in = [
            {"user_id": id_, "token_hash": security.hash_token(t), "expires_at": expires}
            for id_, t in tokens.items()
        ]
        db.execute(insert(UserSession), signed_in)
    client = TestClient(app)
    browsers = {}
    for id_, token in tokens.items():
        browsers[id_] = Browser(client, security.csrf_token(token))
        browsers[id_].cookie = f"peerloom_session={token}"
    return f"/spaces/{space}", browsers  # type: ignore[return-value]


class Browser(Person):
    """Everyone shares one client here, so each sends their own cookie."""

    cookie = ""

    def call(self, method: str, path: str, json: Any = None, **kwargs: Any) -> Any:
        headers = {"Cookie": self.cookie, **kwargs.pop("headers", {})}
        return super().call(method, path, json, headers=headers, **kwargs)


@pytest.mark.parametrize("number", range(SPACES))
@pytest.mark.parametrize("size", [30, 60])
@pytest.mark.parametrize("condition", ["balanced", "mismatched"])
def test_the_application_chooses_as_the_benchmark_did(
    app: FastAPI,
    clock: Clock,
    capsys: pytest.CaptureFixture[str],
    condition: str,
    size: int,
    number: int,
) -> None:
    clock.time = datetime(2027, 1, 11, tzinfo=UTC)  # The start of a week
    path, browsers = store(app, condition, size, number)
    engine_space = make_space(condition, size, number)
    turns = sorted(browsers)
    random.Random(f"{condition}-{size}-{number}").shuffle(turns)
    chosen: Counter[uuid.UUID] = Counter()
    for n, turn in enumerate(turns):
        people = suggest(engine_space, engine_space.members[turn]).people
        items = ok(browsers[turn].get(f"{path}/suggestions?limit=100"))["items"]
        assert [i["person"]["id"] for i in items] == [str(p.member_id) for p in people[:100]]
        if not people:
            continue
        helper = people[0].member_id
        body = {
            "to": str(helper),
            "skill_id": items[0]["taught"]["id"],
            "starts_at": (clock.time + timedelta(minutes=15 * (n + 1))).isoformat(),
            "minutes": 15,
        }
        asked = ok(browsers[turn].post(f"{path}/requests", body))
        ok(browsers[helper].post(f"{path}/requests/{asked['id']}/accept"))
        chosen[helper] += 1
        with_session(engine_space, engine_space.members[helper])

    # The published benchmark recorded the same week for this very space.
    with RESULTS.open() as file:
        published = {
            row["method"]: row
            for row in csv.DictReader(file)
            if (row["condition"], row["size"], row["number"]) == (condition, str(size), str(number))
        }
    ours = published["peerloom"]
    busiest = sum(n for _, n in chosen.most_common(max(1, round(int(ours["helpers"]) / 10))))
    found = sum(chosen.values())
    expected = [int(ours[name]) for name in ("found", "busiest", "used")]
    assert [found, busiest, len(chosen)] == expected
    with capsys.disabled():
        base = published["most skills"]
        print(
            f"\nWORKLOAD,{condition},{size},{number},{found},{busiest},"
            f"{base['found']},{base['busiest']}",
            end="",
        )
