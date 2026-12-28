"""Criterion 3.7: every suggested replacement can really be booked, and says if the time changes."""

import random
from datetime import datetime, timedelta
from typing import Any

import pytest
from sqlalchemy.orm import Session

from tests.booking import (
    AT,
    HOUR,
    ask,
    book,
    cancel,
    free,
    limit,
    offers,
    ok,
    wants,
)
from tests.conftest import Clock, NewPerson, Person, World, code_of, crowd, join


@pytest.fixture(autouse=True)
def fixed(clock: Clock) -> None:
    pass


def replacements(person: Person, space: str, made: Any) -> list[dict[str, Any]]:
    path = f"{space}/sessions/{made['id']}/replacements"
    return list(ok(person.get(path, params={"limit": 100}))["items"])


def summary(items: list[dict[str, Any]]) -> list[tuple[str, str, bool]]:
    return [(i["person"]["display_name"], i["kind"], i["time_changes"]) for i in items]


@pytest.mark.parametrize("seed", range(12))
def test_every_replacement_can_be_booked_as_shown(
    world: World, new_person: NewPerson, db: Session, clock: Clock, seed: int
) -> None:
    """Random groups. Each replacement is booked through the API, and then cancelled again."""
    rng = random.Random(seed)
    space, me, teacher = world.space, world.member, world.organiser
    helpers = crowd(world, new_person, *(f"H{n}" for n in range(6)))
    guest = helpers.pop()
    # Another space, to have bookings that this one knows nothing about
    for person in helpers:
        join(world.stranger, person, world.other_space)
    offers(world.stranger, world.other_space, "Rust")
    limit(world.stranger, world.other_space, 20)

    wants(me, space, "SQL", rng.randint(0, 1), 3)
    offers(teacher, space, "SQL")
    free(me, space, (2, "17:00", "21:00"), (4, "09:00", "12:00"))
    for n, person in enumerate(helpers):
        offers(person, space, "SQL", level=rng.randint(1, 3), open_to_requests=rng.random() < 0.8)
        days = rng.sample(range(7), rng.randint(0, 4))
        free(person, space, *((d, *rng.choice(HOURS)) for d in {2, *days} if rng.random() < 0.85))
        limit(person, space, rng.randint(1, 2))
        if rng.random() < 0.4:
            book(person, world.stranger, world.other_space, AT + n * timedelta(days=7), name="Rust")
        if rng.random() < 0.4:
            at = AT + timedelta(hours=rng.choice([-26, 30, 15 * 24]))
            asked = ask(guest, person, space, at)
            if asked.status_code == 201:
                path = f"{space}/requests/{asked.json()['id']}/accept"
                made = person.post(path)
                if made.status_code == 201 and rng.random() < 0.7:
                    patch = {"version": made.json()["version"], "seat_count": 2}
                    ok(person.patch(f"{space}/sessions/{made.json()['id']}", patch))

    lost = book(me, teacher, space)
    cancel(db, teacher, space, lost["id"])
    items = replacements(me, space, lost)
    people = {p.ids[space]: p for p in helpers}
    changes = [item["time_changes"] for item in items]
    assert changes == sorted(changes)  # Those that keep the time come first.
    for item in items:
        assert item["person"]["id"] in people  # Never the teacher who cancelled
        same = (item["starts_at"], item["ends_at"]) == (lost["starts_at"], lost["ends_at"])
        assert item["time_changes"] == (not same)
        if item["kind"] == "open_session":
            joined = me.post(f"{space}/sessions/{item['session_id']}/seats")
            assert joined.status_code == 201, joined.text
            made = joined.json()
        else:
            at = datetime.fromisoformat(item["starts_at"])
            asked = ok(ask(me, people[item["person"]["id"]], space, at))
            path = f"{space}/requests/{asked['id']}/accept"
            made = ok(people[item["person"]["id"]].post(path))
        assert (made["starts_at"], made["ends_at"]) == (item["starts_at"], item["ends_at"])
        cancel(db, me, space, made["id"])

    # The other way round: anyone who can take the original time is offered it.
    offered = {i["person"]["id"] for i in items if not i["time_changes"]}
    for id_, person in people.items():
        week = ok(person.get(f"{space}/me/availability"))["slots"]
        covers = any(
            s["weekday"] == 2 and s["start"] <= "18:00" and s["end"] >= "19:00" for s in week
        )
        listed = ok(me.get(f"{space}/suggestions?skill_id={lost['skill']['id']}&limit=100"))
        suggested = {i["person"]["id"] for i in listed["items"] if not i["related"]}
        if covers and id_ in suggested and id_ not in offered:
            asked = ask(me, person, space, AT)
            if asked.status_code == 201:
                path = f"{space}/requests/{asked.json()['id']}"
                assert person.post(f"{path}/accept").status_code == 409


HOURS = [("17:00", "20:00"), ("18:00", "19:00"), ("18:30", "21:00"), ("09:00", "10:00")]


def test_the_order_and_the_reasons(world: World, new_person: NewPerson, db: Session) -> None:
    ana, bo, cy, dee = crowd(world, new_person, "Ana", "Bo", "Cy", "Dee")
    space, me, teacher = world.space, world.member, world.organiser
    wants(me, space, "SQL")
    free(me, space, (2, "18:00", "19:00"), (3, "18:00", "20:00"))
    for person in (teacher, ana, bo, cy):
        offers(person, space, "SQL")
    free(ana, space, (2, "17:00", "19:00"))
    free(bo, space, (3, "18:00", "20:00"))
    lost = book(me, teacher, space)
    book(dee, cy, space, AT + 4 * HOUR, seats=2)  # An open seat later that day
    cancel(db, teacher, space, lost["id"])

    items = replacements(me, space, lost)
    assert summary(items) == [
        ("Ana", "person", False),
        ("Cy", "open_session", True),
        ("Bo", "person", True),
    ]
    assert items[2]["starts_at"] == "2027-01-14T18:00:00Z"  # The closest hour that both share
    assert items[0]["reasons"][0]["code"] == "teaches_skill"
    assert items[1]["session_id"]

    # An open session at the very same time keeps the time, and is certain, so it comes first.
    book(dee, bo, space, AT, seats=2)
    assert summary(replacements(me, space, lost))[:2] == [
        ("Bo", "open_session", False),
        ("Ana", "person", False),
    ]


def test_only_learners_who_lost_a_session_see_replacements(
    world: World, new_person: NewPerson, db: Session
) -> None:
    [ana] = crowd(world, new_person, "Ana")
    space, me, teacher = world.space, world.member, world.organiser
    offers(teacher, space, "SQL")
    made = book(me, teacher, space, seats=2)
    path = f"{space}/sessions/{made['id']}/replacements"
    ok(ana.post(f"{space}/sessions/{made['id']}/seats"))
    assert code_of(me.get(path)) == (409, "not_affected")
    cancel(db, ana, space, made["id"])  # Ana chose to go.
    cancel(db, teacher, space, made["id"])
    assert ok(me.get(path))["items"] == []
    assert code_of(ana.get(path)) == (404, "not_found")
    assert code_of(teacher.get(path)) == (409, "not_affected")


def test_replacements_after_the_original_time_has_passed(
    world: World, new_person: NewPerson, db: Session, clock: Clock
) -> None:
    [ana] = crowd(world, new_person, "Ana")
    space, me, teacher = world.space, world.member, world.organiser
    for person in (teacher, ana):
        offers(person, space, "SQL")
        free(person, space, (2, "18:00", "19:00"))
    free(me, space, (2, "18:00", "19:00"))
    lost = book(me, teacher, space)
    cancel(db, teacher, space, lost["id"])
    clock.time = AT + timedelta(minutes=5)
    [item] = replacements(me, space, lost)
    assert (item["starts_at"], item["time_changes"]) == ("2027-01-20T18:00:00Z", True)


def test_an_open_session_must_have_something_to_teach(
    world: World, new_person: NewPerson, db: Session
) -> None:
    """A teacher at the learner's own level is no more use in an open seat than as a suggestion."""
    ana, bo, dee = crowd(world, new_person, "Ana", "Bo", "Dee")
    space, me, teacher = world.space, world.member, world.organiser
    wants(me, space, "SQL", 1, 3)
    offers(teacher, space, "SQL")
    offers(ana, space, "SQL", level=1)
    offers(bo, space, "SQL", level=2)
    lost = book(me, teacher, space)
    for n, person in enumerate((ana, bo)):
        book(dee, person, space, AT + n * 2 * HOUR, seats=2)
    cancel(db, teacher, space, lost["id"])
    assert summary(replacements(me, space, lost)) == [("Bo", "open_session", True)]
