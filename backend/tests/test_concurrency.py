"""Rules that must hold when requests arrive at the same moment.

Each attempt has its own connection. A barrier releases them together, and the stored rows
are checked as well as the answers.
"""

import uuid
from collections import Counter
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
from typing import Any

import pytest
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import Availability, Goal, Invite, Membership, User
from tests.conftest import PASSWORD, NewPerson, Person, World, invite, skill


def together(*calls: Callable[[], Any]) -> list[int]:
    barrier = Barrier(len(calls))

    def run(call: Callable[[], Any]) -> int:
        barrier.wait(timeout=10)
        return int(call().status_code)

    with ThreadPoolExecutor(len(calls)) as pool:
        return list(pool.map(run, calls))


@pytest.mark.parametrize("_", range(5))
def test_an_invite_is_never_used_too_often(
    world: World, new_person: NewPerson, db: Session, _: int
) -> None:
    made = invite(world.organiser, world.space, max_uses=3)
    people = [new_person() for _ in range(8)]
    answers = together(
        *(lambda p=p: p.post("/invites/accept", {"code": made["code"]}) for p in people)
    )
    assert Counter(answers) == {200: 3, 404: 5}
    assert db.get_one(Invite, uuid.UUID(made["id"])).use_count == 3
    space_id = world.space.split("/")[-1]
    count = select(func.count()).select_from(Membership).where(Membership.space_id == space_id)
    assert db.scalar(count) == 5


@pytest.mark.parametrize("_", range(5))
def test_joining_twice_at_once_uses_the_invite_once(
    world: World, new_person: NewPerson, db: Session, _: int
) -> None:
    made, person = invite(world.organiser, world.space), new_person()
    call = lambda: person.post("/invites/accept", {"code": made["code"]})  # noqa: E731
    assert together(call, call, call) == [200] * 3
    assert db.get_one(Invite, uuid.UUID(made["id"])).use_count == 1


@pytest.mark.parametrize("_", range(10))
@pytest.mark.parametrize("how", ["leave", "step down", "remove each other"])
def test_two_organisers_cannot_both_go(world: World, db: Session, how: str, _: int) -> None:
    a, b = world.organiser, world.member

    def member(person: Person) -> str:
        return f"{world.space}/members/{person.ids['membership']}"

    a.patch(member(b), {"role": "organiser"})
    calls: dict[str, list[Callable[[], Any]]] = {
        "leave": [lambda: a.delete(member(a)), lambda: b.delete(member(b))],
        "step down": [
            lambda: a.patch(member(a), {"role": "member"}),
            lambda: b.patch(member(b), {"role": "member"}),
        ],
        "remove each other": [lambda: a.delete(member(b)), lambda: b.delete(member(a))],
    }
    answers = together(*calls[how])
    assert sum(status < 300 for status in answers) == 1, answers
    space_id = world.space.split("/")[-1]
    left = select(func.count()).select_from(Membership)
    left = left.where(Membership.space_id == space_id, Membership.role == "organiser")
    assert db.scalar(left.where(Membership.status == "active")) == 1


@pytest.mark.parametrize("_", range(5))
def test_registering_twice_at_once(visitor: Callable[[], Person], db: Session, _: int) -> None:
    body = {"display_name": "A", "email": "twice@example.com", "password": PASSWORD}
    people = [visitor() for _ in range(4)]
    answers = together(*(lambda p=p: p.post("/auth/register", body) for p in people))
    assert Counter(answers) == {201: 1, 409: 3}
    assert db.scalar(select(func.count()).select_from(User)) == 1


@pytest.mark.parametrize("_", range(5))
def test_two_saves_of_the_week_do_not_mix(world: World, db: Session, _: int) -> None:
    def week(zone: str, weekday: int) -> dict[str, Any]:
        slots = [
            {"weekday": weekday, "start": f"{h:02}:00", "end": f"{h:02}:30"} for h in range(20)
        ]
        return {"time_zone": zone, "slots": slots}

    path = f"{world.space}/me/availability"
    answers = together(
        lambda: world.member.put(path, week("UTC", 0)),
        lambda: world.member.put(path, week("Asia/Kolkata", 1)),
    )
    assert answers == [200, 200]
    rows = db.execute(select(Availability.time_zone, Availability.weekday)).all()
    assert len(rows) == 20
    assert len(set(rows)) == 1


@pytest.mark.parametrize("_", range(10))
def test_an_edit_during_removal_leaves_nothing_behind(world: World, db: Session, _: int) -> None:
    goal = {"text": "Private", "skill_id": skill("SQL")}
    member = f"{world.space}/members/{world.member.ids['membership']}"
    edit, removal = together(
        lambda: world.member.post(f"{world.space}/me/goals", goal),
        lambda: world.organiser.delete(member),
    )
    assert removal == 204
    assert edit in {201, 404}
    assert db.scalar(select(func.count()).select_from(Goal)) == 0


def test_attempts_are_counted_exactly(visitor: Callable[[], Person]) -> None:
    people = [visitor() for _ in range(16)]
    body = {"email": "nobody@example.com", "password": "wrong"}
    answers = together(*(lambda p=p: p.post("/auth/sign-in", body) for p in people))
    assert Counter(answers) == {401: 10, 429: 6}
