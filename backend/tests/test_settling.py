"""Sessions that nobody settles (D61), levels, and what is waiting for someone (D64)."""

import uuid
from datetime import timedelta

import pytest
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models import Event, LearningSession
from tests.booking import (
    AT,
    HOUR,
    ask,
    book,
    cancel,
    events,
    offers,
    ok,
    propose,
    stored,
    swap,
    wants,
)
from tests.conftest import Clock, NewPerson, Person, World, code_of, crowd, skill

END = AT + HOUR
LIMIT = END + timedelta(days=14)


@pytest.fixture(autouse=True)
def fixed(clock: Clock) -> Clock:
    return clock


@pytest.mark.parametrize("answers", ["none", "teacher only", "learner only", "conflict"])
def test_a_session_nobody_settles_ends_after_14_days(
    world: World, clock: Clock, db: Session, answers: str
) -> None:
    space, teacher, learner = world.space, world.organiser, world.member
    offers(teacher, space, "SQL")
    wants(learner, space, "SQL")
    path = f"{space}/sessions/{book(learner, teacher, space)['id']}"
    clock.time = END
    if answers in {"teacher only", "conflict"}:
        body = {"happened": answers == "teacher only"}
        ok(teacher.post(f"{path}/reflections", body))
    if answers in {"learner only", "conflict"}:
        ok(learner.post(f"{path}/reflections", {"happened": True, "new_level": 2}))

    clock.time = LIMIT - timedelta(seconds=1)
    before = ok(learner.get(path))
    assert before["status"] == "confirmed"
    assert before["answer_by"] == LIMIT.isoformat().replace("+00:00", "Z")

    assert len(ok(learner.get(f"{space}/graph"))["connections"]) == 1

    clock.time = LIMIT
    assert ok(learner.get(f"{space}/graph"))["connections"] == []  # Before anything is stored
    after = ok(learner.get(path))
    assert after["status"] == "unconfirmed"
    # What people said stays visible to them, including a disagreement.
    assert after["answers"] == before["answers"]
    assert after["answers_conflict"] == (answers == "conflict")
    late = learner.post(f"{path}/reflections", {"happened": True})
    assert code_of(late) == (409, "already_unconfirmed")
    changed = learner.patch(path, {"version": after["version"], "notes": "Late"})
    assert code_of(changed) == (409, "already_unconfirmed")
    for action, body in (
        ("cancel", {"version": after["version"]}),
        ("keep", None),
        ("seats", None),
    ):
        refused = teacher.post(f"{path}/{action}", body)
        assert refused.status_code in {403, 409}, (action, refused.text)
    assert "session.unconfirmed" not in events(db)

    # It is stored once, when someone involved lists their sessions.
    for _ in range(2):
        [row] = ok(learner.get(f"{space}/sessions?when=past"))["items"]
        assert row["status"] == "unconfirmed"
    db.rollback()
    history = db.scalars(select(Event).where(Event.type == "session.unconfirmed")).all()
    assert [event.actor_id for event in history] == [None]
    # It was never completed, so nothing was learned.
    [mine] = ok(learner.get(f"{space}/me/skills"))["items"]
    assert (mine["direction"], mine["level"]) == ("learn", 0)
    graph = ok(learner.get(f"{space}/graph?lens=completed"))
    assert graph["people"] == []


def test_it_is_final_in_the_database_too(world: World, clock: Clock, db: Session) -> None:
    offers(world.organiser, world.space, "SQL")
    made = book(world.member, world.organiser, world.space)
    clock.time = LIMIT
    ok(world.member.get(f"{world.space}/sessions?when=past"))
    db.rollback()
    s = LearningSession
    change = update(s).where(s.id == uuid.UUID(made["id"])).values(status="completed")
    with pytest.raises(IntegrityError, match="final"):
        db.execute(change)


def test_a_teacher_who_left_does_not_keep_it_open(
    world: World, new_person: NewPerson, clock: Clock, db: Session
) -> None:
    """The limit recorded in Phase 3: nobody was left who could settle it."""
    [ana] = crowd(world, new_person, "Ana")
    space = world.space
    offers(ana, space, "SQL")
    path = f"{space}/sessions/{book(world.member, ana, space)['id']}"
    clock.time = END
    assert ana.delete(f"{space}/members/{ana.ids[space]}").status_code == 204
    ok(world.member.post(f"{path}/reflections", {"happened": True}))
    assert ok(world.member.get(path))["status"] == "confirmed"
    clock.time = LIMIT
    assert ok(world.member.get(path))["status"] == "unconfirmed"


def test_outsiders_do_not_store_it(
    world: World, new_person: NewPerson, clock: Clock, db: Session
) -> None:
    [ana] = crowd(world, new_person, "Ana")
    offers(world.organiser, world.space, "SQL")
    book(world.member, world.organiser, world.space)
    clock.time = LIMIT
    before = stored(db)
    assert ok(ana.get(f"{world.space}/sessions?when=past"))["items"] == []
    assert stored(db) == before


# --- Levels -----------------------------------------------------------------------------


@pytest.mark.parametrize("new_level", [None, 1, 2, 3])
def test_completing_a_session_is_not_proof_of_a_level(
    world: World, clock: Clock, new_level: int | None
) -> None:
    """A level changes only when the learner says so, and offering it is a separate choice."""
    space, teacher, learner = world.space, world.organiser, world.member
    offers(teacher, space, "SQL")
    wants(learner, space, "SQL", 0, 3)
    path = f"{space}/sessions/{book(learner, teacher, space)['id']}/reflections"
    clock.time = END
    ok(teacher.post(path, {"happened": True}))
    ok(learner.post(path, {"happened": True, "new_level": new_level}))
    [mine] = ok(learner.get(f"{space}/me/skills"))["items"]
    assert mine["level"] == (new_level or 0)
    if new_level == 3:  # The target was reached.
        assert (mine["direction"], mine["open_to_requests"]) == ("teach", False)
    else:
        assert mine["direction"] == "learn"
    found = ok(teacher.get(f"{space}/suggestions?skill_id={skill('SQL')}"))
    assert found["items"] == []


# --- What is waiting --------------------------------------------------------------------


def test_what_is_waiting(world: World, new_person: NewPerson, clock: Clock, db: Session) -> None:
    [ana] = crowd(world, new_person, "Ana")
    space, me, other = world.space, world.member, world.organiser
    offers(me, space, "Git")
    offers(other, space, "SQL")
    offers(ana, space, "SQL")

    def waiting(person: Person = me) -> tuple[int, ...]:
        return tuple(ok(person.get(f"{space}/waiting")).values())

    assert waiting() == (0, 0, 0, 0)
    asked = ok(ask(other, me, space, AT + 5 * HOUR, name="Git"))
    assert (waiting(), waiting(other)) == ((1, 0, 0, 0), (0, 0, 0, 0))
    ok(me.post(f"{space}/requests/{asked['id']}/decline"))
    assert waiting() == (0, 0, 0, 0)
    swapped = ok(propose(other, me, space, ("Git", AT + 5 * HOUR), ("SQL", AT + 7 * HOUR)))
    assert (waiting(), waiting(other)) == ((1, 0, 0, 0), (0, 0, 0, 0))  # Both halves, one answer
    ok(me.post(f"{space}/swaps/{swapped['id']}/decline"))

    first, second, _ = swap(me, other, space)  # I learn SQL at AT, and teach Git later.
    cancel(db, other, space, first["id"])
    assert waiting() == (0, 0, 1, 1)
    ok(me.post(f"{space}/sessions/{second['id']}/keep"))
    assert waiting() == (0, 0, 0, 1)

    # The other person cancelled it, so it is not counted for them. A learner who cancels is
    # not told about it either, but the teacher is.
    assert waiting(other)[3] == 0
    lesson = book(ana, other, space, AT + 24 * HOUR)
    cancel(db, ana, space, lesson["id"])
    assert (waiting(ana)[3], waiting(other)[3]) == (0, 1)

    clock.time = AT + 3 * HOUR
    assert waiting()[1] == waiting(other)[1] == 1
    assert waiting(ana) == (0, 0, 0, 0)
    ok(me.post(f"{space}/sessions/{second['id']}/reflections", {"happened": True}))
    assert (waiting()[1], waiting(other)[1]) == (0, 1)
    clock.time = LIMIT + 5 * HOUR
    assert waiting(other) == (0, 0, 0, 0)
