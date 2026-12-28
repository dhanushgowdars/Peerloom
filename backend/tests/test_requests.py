"""Criteria 3.1, 3.5 and 3.10 for requests and swaps."""

import uuid
from collections import Counter
from datetime import timedelta
from typing import Any

import pytest
from sqlalchemy import func, select, text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.orm import Session

from app.models import Booking, Event, IdempotentResult, LearningSession, SessionRequest, Swap
from tests.booking import (
    AT,
    HOUR,
    NOW,
    ask,
    book,
    events,
    limit,
    offers,
    ok,
    propose,
    stored,
    swap,
    when,
)
from tests.conftest import Clock, NewPerson, Person, World, code_of, crowd, join, skill


@pytest.fixture(autouse=True)
def profiles(world: World, clock: Clock) -> None:
    offers(world.organiser, world.space, "SQL")
    offers(world.member, world.space, "Git")


# --- Every state, and every action in it (3.1, 3.10) ------------------------------------

STATES = ["pending", "accepted", "declined", "withdrawn", "expired"]
ACTIONS = ["accept", "decline", "withdraw", "counter"]
BECOMES = {
    "accept": "accepted",
    "decline": "declined",
    "withdraw": "withdrawn",
    "counter": "declined",
}
# What is recorded, apart from the change of state itself
ALSO = {"accept": {"session.confirmed": 1}, "counter": {"request.sent": 1}}


def act(person: Person, space: str, kind: str, id_: str, action: str) -> Any:
    body = {"starts_at": (AT + 5 * HOUR).isoformat()} if action == "counter" else None
    return person.post(f"{space}/{kind}s/{id_}/{action}", body)


@pytest.mark.parametrize("who", ["sender", "recipient"])
@pytest.mark.parametrize("action", ACTIONS)
@pytest.mark.parametrize("state", STATES)
def test_every_action_on_a_request_in_every_state(
    world: World, db: Session, clock: Clock, state: str, action: str, who: str
) -> None:
    people = {"sender": world.member, "recipient": world.organiser}
    id_ = ok(ask(world.member, world.organiser, world.space))["id"]
    if state == "expired":
        clock.time = AT
    elif state != "pending":
        by = "sender" if state == "withdrawn" else "recipient"
        step = {"accepted": "accept", "declined": "decline", "withdrawn": "withdraw"}[state]
        ok(act(people[by], world.space, "request", id_, step))

    before, counted = stored(db), events(db)
    response = act(people[who], world.space, "request", id_, action)
    allowed = state == "pending" and (who == "sender") == (action == "withdraw")
    if not allowed:
        assert code_of(response)[0] in {403, 409}, response.text
        assert stored(db) == before
        return
    ok(response)
    db.rollback()
    row = db.get_one(SessionRequest, uuid.UUID(id_), populate_existing=True)
    assert row.status == BECOMES[action]
    assert events(db) - counted == Counter({f"request.{row.status}": 1, **ALSO.get(action, {})})


@pytest.mark.parametrize("who", ["sender", "recipient"])
@pytest.mark.parametrize("action", ["accept", "decline", "withdraw"])
@pytest.mark.parametrize("state", STATES)
def test_every_action_on_a_swap_in_every_state(
    world: World, db: Session, clock: Clock, state: str, action: str, who: str
) -> None:
    people = {"sender": world.member, "recipient": world.organiser}
    made = ok(propose(world.member, world.organiser, world.space))
    if state == "expired":
        clock.time = AT
    elif state != "pending":
        by = "sender" if state == "withdrawn" else "recipient"
        step = {"accepted": "accept", "declined": "decline", "withdrawn": "withdraw"}[state]
        ok(act(people[by], world.space, "swap", made["id"], step))

    before, counted = stored(db), events(db)
    response = act(people[who], world.space, "swap", made["id"], action)
    if state != "pending" or (who == "sender") != (action == "withdraw"):
        assert code_of(response)[0] in {403, 409}, response.text
        assert stored(db) == before
        return
    ok(response)
    status = BECOMES[action]
    db.rollback()
    assert db.get_one(Swap, uuid.UUID(made["id"])).status == status
    assert set(db.scalars(select(SessionRequest.status))) == {status}
    more = {"session.confirmed": 2} if action == "accept" else {}
    assert events(db) - counted == Counter({f"swap.{status}": 1, f"request.{status}": 2, **more})


@pytest.mark.parametrize("table", ["requests", "swaps", "sessions"])
def test_the_database_keeps_a_final_state(world: World, db: Session, table: str) -> None:
    """Whatever the application does, a finished request, swap or session is never reopened."""
    swap(world.member, world.organiser, world.space)
    first = "confirmed" if table == "sessions" else "pending"
    states = ["confirmed", "completed", "cancelled", "not_held"] if table == "sessions" else STATES
    if table != "sessions":
        db.execute(text("ALTER TABLE swaps DROP CONSTRAINT ck_swaps_both"))
    for old in states:
        for new in states:
            with db.begin_nested() as step:
                db.execute(text(f"ALTER TABLE {table} DISABLE TRIGGER USER"))
                db.execute(text(f"UPDATE {table} SET status = '{old}'"))
                db.execute(text(f"ALTER TABLE {table} ENABLE TRIGGER USER"))
                change = text(f"UPDATE {table} SET status = '{new}'")
                if old in {first, new}:
                    db.execute(change)
                else:
                    with pytest.raises(DBAPIError, match="status is final"), db.begin_nested():
                        db.execute(change)
                step.rollback()
    db.rollback()


def test_half_a_swap_cannot_be_answered_alone(world: World, db: Session) -> None:
    made = ok(propose(world.member, world.organiser, world.space))
    before = stored(db)
    for half in ("learn", "teach"):
        for action in ("accept", "decline", "counter"):
            response = act(world.organiser, world.space, "request", made[half]["id"], action)
            assert code_of(response) == (409, "part_of_swap")
        response = act(world.member, world.space, "request", made[half]["id"], "withdraw")
        assert code_of(response) == (409, "part_of_swap")
    assert stored(db) == before


# --- Asking -----------------------------------------------------------------------------


def test_a_request_says_what_was_asked(world: World) -> None:
    asked = ok(ask(world.member, world.organiser, world.space, message="  Joins please "))
    assert (asked["status"], asked["message"]) == ("pending", "Joins please")
    assert asked["sender"]["display_name"] == "Mina"
    assert asked["teacher_id"] == asked["recipient"]["id"] == world.organiser.ids["membership"]
    assert asked["starts_at"] == "2027-01-13T18:00:00Z"
    assert asked["ends_at"] == "2027-01-13T19:00:00Z"
    # It cannot outlive the time that it is for.
    assert asked["expires_at"] == asked["starts_at"]
    later = ok(ask(world.organiser, world.member, world.space, AT + 9 * 24 * HOUR, name="Git"))
    assert later["expires_at"] == "2027-01-14T09:00:00Z"  # 72 hours after now

    for person, box, count in [
        (world.member, "sent", 1),
        (world.member, "received", 1),
        (world.organiser, "all", 2),
    ]:
        page = ok(person.get(f"{world.space}/requests?box={box}"))
        assert len(page["items"]) == count


@pytest.mark.parametrize(
    ("change", "code"),
    [
        ({"starts_at": NOW.isoformat()}, "invalid_time"),
        ({"starts_at": (NOW + timedelta(days=91)).isoformat()}, "invalid_time"),
        ({"starts_at": "2027-01-13T18:00:00"}, "invalid_input"),  # No offset
        ({"starts_at": "2027-01-13T18:00:30Z"}, "invalid_input"),
        ({"starts_at": "0001-01-01T00:00:00+14:00"}, "invalid_input"),
        ({"minutes": 10}, "invalid_input"),
        ({"minutes": 181}, "invalid_input"),
        ({"message": "x" * 281}, "invalid_input"),
        ({"skill_id": str(uuid.UUID(int=0))}, "unknown_skill"),
        ({"skill_id": skill("Figma")}, "not_offered"),
        ({"to": "me"}, "not_yourself"),
        ({"to": str(uuid.UUID(int=0))}, "not_found"),
    ],
)
def test_requests_that_make_no_sense_are_refused(
    world: World, db: Session, change: dict[str, Any], code: str
) -> None:
    if change.get("to") == "me":
        change = {"to": world.member.ids["membership"]}
    body = {"to": world.organiser.ids["membership"], **when(), **change}
    before = stored(db)
    response = world.member.post(f"{world.space}/requests", body)
    assert response.json()["code"] == code
    assert stored(db) == before


def test_someone_closed_to_requests_cannot_be_asked(world: World) -> None:
    offers(world.organiser, world.space, "Figma", open_to_requests=False)
    response = ask(world.member, world.organiser, world.space, name="Figma")
    assert code_of(response) == (409, "not_offered")


def test_the_same_thing_is_not_asked_twice(world: World, clock: Clock) -> None:
    ok(ask(world.member, world.organiser, world.space))
    again = ask(world.member, world.organiser, world.space, AT + HOUR)
    assert code_of(again) == (409, "already_asked")
    clock.time = AT  # The first has expired, so it can be asked again.
    ok(ask(world.member, world.organiser, world.space, AT + HOUR))


def test_only_so_many_requests_can_wait(world: World, new_person: NewPerson) -> None:
    limit(world.organiser, world.space, 20)
    known = {s["name"]: s["id"] for s in ok(world.member.get(f"{world.space}/skills"))["items"]}
    names = [n for n in known if n != "SQL"][:20]
    offers(world.organiser, world.space, *names)
    answers = [
        ask(world.member, world.organiser, world.space, AT, name=name) for name in [*names, "SQL"]
    ]
    assert [a.status_code for a in answers[:20]] == [201] * 20
    assert code_of(answers[20]) == (409, "too_many_requests")


def test_expiry_is_recorded_once_without_an_actor(world: World, db: Session, clock: Clock) -> None:
    ok(ask(world.member, world.organiser, world.space))
    offers(world.organiser, world.space, "Figma")
    ok(propose(world.member, world.organiser, world.space, ("Figma", AT), ("Git", AT + 9 * HOUR)))
    clock.time = AT
    for _ in range(3):
        items = ok(world.organiser.get(f"{world.space}/requests"))["items"]
        assert {item["status"] for item in items} == {"expired"}
    found = events(db)
    assert (found["request.expired"], found["swap.expired"]) == (3, 1)
    actors = db.scalars(select(Event.actor_id).where(Event.type.like("%.expired")))
    assert set(actors) == {None}


# --- Another time -----------------------------------------------------------------------


def test_another_time_can_go_back_and_forth(world: World, db: Session) -> None:
    me, teacher, space = world.member, world.organiser, world.space
    first = ok(ask(me, teacher, space))
    path = f"{space}/requests"
    same = {"starts_at": AT.isoformat()}
    assert code_of(teacher.post(f"{path}/{first['id']}/counter", same)) == (422, "same_time")

    body = {"starts_at": (AT + HOUR).isoformat(), "minutes": 45, "message": "A bit later?"}
    second = ok(teacher.post(f"{path}/{first['id']}/counter", body))
    assert second["previous_id"] == first["id"]
    assert second["recipient"]["id"] == me.ids["membership"]
    assert second["teacher_id"] == teacher.ids["membership"]  # Still the one who teaches
    third = ok(
        me.post(f"{path}/{second['id']}/counter", {"starts_at": (AT + 3 * HOUR).isoformat()})
    )
    made = ok(teacher.post(f"{path}/{third['id']}/accept"))
    assert made["teacher"]["display_name"] == "Olu"
    assert [p["display_name"] for p in made["learners"]] == ["Mina"]
    assert made["starts_at"] == "2027-01-13T21:00:00Z"
    statuses = list(db.scalars(select(SessionRequest.status).order_by(SessionRequest.created_at)))
    assert statuses == ["declined", "declined", "accepted"]


# --- Being busy, and weekly limits ------------------------------------------------------


def test_someone_elsewhere_is_only_unavailable(world: World, new_person: NewPerson) -> None:
    """A booking in another space blocks the time, and nothing about it is said."""
    teacher = world.organiser
    join(world.stranger, teacher, world.other_space)
    offers(world.stranger, world.other_space, "SQL")
    book(teacher, world.stranger, world.other_space)
    asked = ok(ask(world.member, teacher, world.space, AT + HOUR / 2))  # Not refused yet
    path = f"{world.space}/requests/{asked['id']}"
    refused = teacher.post(f"{path}/accept")
    assert code_of(refused) == (409, "already_booked")  # Their own time, so they are told

    back = ok(teacher.post(f"{path}/counter", {"starts_at": (AT + 2 * HOUR).isoformat()}))
    book(teacher, world.stranger, world.other_space, AT + 2 * HOUR)
    response = world.member.post(f"{world.space}/requests/{back['id']}/accept")
    assert response.json() == {
        "type": "about:blank",
        "title": "The other person is not available at this time",
        "status": 409,
        "code": "not_available",
    }


def test_sessions_can_touch_but_not_overlap(world: World) -> None:
    me, teacher, space = world.member, world.organiser, world.space
    limit(teacher, space, 5)
    book(me, teacher, space)
    assert code_of(ask(me, teacher, space, AT + timedelta(minutes=59)))[1] == "already_booked"
    book(me, teacher, space, AT + HOUR)
    book(me, teacher, space, AT - HOUR)


def test_the_weekly_limit_is_kept_when_accepting(world: World, new_person: NewPerson) -> None:
    teacher, space = world.organiser, world.space
    limit(teacher, space, 1)
    others = crowd(world, new_person, "Ana", "Bo")
    first, second = (
        ok(ask(p, teacher, space, AT + n * 2 * HOUR))["id"] for n, p in enumerate(others)
    )
    ok(teacher.post(f"{space}/requests/{first}/accept"))
    assert code_of(teacher.post(f"{space}/requests/{second}/accept")) == (409, "week_full")
    assert code_of(ask(world.member, teacher, space, AT + 4 * HOUR)) == (409, "week_full")
    # The next week is separate, starting on Monday in the space's time zone.
    book(world.member, teacher, space, AT + timedelta(days=5))


# --- Swaps ------------------------------------------------------------------------------


def test_a_swap_makes_two_sessions(world: World, db: Session) -> None:
    first, second, id_ = swap(world.member, world.organiser, world.space)
    assert (first["teacher"]["display_name"], first["skill"]["name"]) == ("Olu", "SQL")
    assert (second["teacher"]["display_name"], second["skill"]["name"]) == ("Mina", "Git")
    assert first["other_half"]["session_id"] == second["id"]
    row = db.get_one(Swap, uuid.UUID(id_))
    assert row.proposer_accepted_at
    assert row.partner_accepted_at
    assert db.scalar(select(func.count()).select_from(Booking)) == 4


def test_a_swap_needs_both_halves_to_be_possible(world: World, db: Session) -> None:
    me, other, space = world.member, world.organiser, world.space
    limit(me, space, 1)
    ana = world.stranger
    join(world.organiser, ana, space)
    made = ok(propose(me, other, space))
    book(ana, me, space, AT + 24 * HOUR, name="Git")  # Fills the proposer's week
    before = stored(db)
    response = other.post(f"{space}/swaps/{made['id']}/accept")
    assert code_of(response) == (409, "week_full")
    assert stored(db) == before


@pytest.mark.parametrize(
    ("learn", "teach", "code"),
    [
        (("SQL", AT), ("Git", AT + HOUR / 2), "overlapping_times"),
        (("Git", AT), ("Git", AT + HOUR), "not_offered"),
        (("SQL", AT), ("SQL", AT + HOUR), "not_offered"),
        (("SQL", AT), ("Git", NOW), "invalid_time"),
    ],
)
def test_swaps_that_make_no_sense_are_refused(
    world: World, db: Session, learn: Any, teach: Any, code: str
) -> None:
    before = stored(db)
    response = propose(world.member, world.organiser, world.space, learn, teach)
    assert response.json()["code"] == code
    assert stored(db) == before


# --- Repeats (3.5) ----------------------------------------------------------------------


def test_ten_repeats_make_one_session(world: World, db: Session) -> None:
    """Every step of booking is sent ten times, and each has one effect."""
    me, other, space = world.member, world.organiser, world.space

    def ten(person: Person, path: str, body: Any = None) -> Any:
        before = events(db)
        key = {"Idempotency-Key": str(uuid.uuid4())}
        answers = [person.post(f"{space}{path}", body, headers=key) for _ in range(10)]
        assert len({(a.status_code, a.text) for a in answers}) == 1, answers[1].text
        ok(answers[0])
        assert max((events(db) - before).values()) <= 2
        return answers[0].json()

    asked = ten(me, "/requests", {"to": other.ids[space], **when()})
    made = ten(other, f"/requests/{asked['id']}/accept")
    assert db.scalar(select(func.count()).select_from(LearningSession)) == 1
    assert events(db)["session.confirmed"] == 1
    ten(other, f"/sessions/{made['id']}/cancel", {"version": made["version"]})
    assert events(db)["session.cancelled"] == 1

    body = {"to": other.ids[space], "learn": when(), "teach": when(AT + 2 * HOUR, name="Git")}
    proposed = ten(me, "/swaps", body)
    ten(other, f"/swaps/{proposed['id']}/accept")
    assert db.scalar(select(func.count()).select_from(LearningSession)) == 3
    assert events(db)["session.confirmed"] == 3


def test_a_key_belongs_to_one_action_and_person(world: World, clock: Clock, db: Session) -> None:
    me, other, space = world.member, world.organiser, world.space
    ok(ask(me, other, space, key="the-same-key"))
    changed = ask(me, other, space, AT + HOUR, key="the-same-key")
    assert code_of(changed) == (422, "key_reused")
    ok(ask(other, me, space, AT + HOUR, name="Git", key="the-same-key"))  # Someone else's

    clock.time = NOW + timedelta(hours=25)  # Keys are forgotten after a day.
    assert code_of(ask(me, other, space, key="the-same-key")) == (409, "already_asked")
    offers(other, space, "Figma")
    ok(ask(me, other, space, name="Figma", key="the-same-key"))
    assert db.scalar(select(func.count()).select_from(IdempotentResult)) == 1


def test_a_refusal_is_not_remembered(world: World) -> None:
    me, other, space = world.member, world.organiser, world.space
    book(me, other, space)
    assert code_of(ask(me, other, space, key="first-try"))[1] == "already_booked"
    ok(ask(me, other, space, AT + 3 * HOUR, key="first-try"))


def test_a_key_is_required(world: World) -> None:
    body = {"to": world.organiser.ids["membership"], **when()}
    for headers in ({"Idempotency-Key": "short"}, {"Idempotency-Key": "x" * 101}):
        response = world.member.post(f"{world.space}/requests", body, headers=headers)
        assert code_of(response) == (422, "invalid_input")
