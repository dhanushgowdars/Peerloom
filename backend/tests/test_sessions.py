"""Criteria 3.1, 3.6, 3.8, 3.10 and 3.11: sessions from booking to completion or cancellation."""

import random
import uuid
from collections import Counter
from datetime import timedelta
from typing import Any

import pytest
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import Booking, LearningSession, MemberSkill, Reflection, Seat, SessionRequest
from tests.booking import (
    AT,
    HOUR,
    ask,
    book,
    cancel,
    events,
    involved,
    offers,
    ok,
    propose,
    stored,
    swap,
    wants,
)
from tests.conftest import Clock, NewPerson, Person, World, code_of, crowd, join, skill


@pytest.fixture(autouse=True)
def profiles(world: World, clock: Clock) -> None:
    offers(world.organiser, world.space, "SQL")
    offers(world.member, world.space, "Git")


def path_of(world: World, made: Any) -> str:
    return f"{world.space}/sessions/{made['id']}"


def reflect(person: Person, path: str, happened: bool = True, **more: Any) -> Any:
    return person.post(f"{path}/reflections", {"happened": happened, **more})


# --- Every state, and every action in it (3.1, 3.10) ------------------------------------

STATES = ["upcoming", "over", "completed", "cancelled", "not_held"]
ACTIONS = ["cancel", "keep", "join", "agenda", "seats", "happened", "did not happen"]
EFFECTS: dict[tuple[str, str, str], dict[str, int]] = {
    ("upcoming", "cancel", "teacher"): {"session.cancelled": 1},
    ("upcoming", "cancel", "learner"): {"session.cancelled": 1, "seat.left": 1},
    ("upcoming", "join", "other"): {"seat.joined": 1},
    ("upcoming", "agenda", "teacher"): {"session.updated": 1},
    ("upcoming", "agenda", "learner"): {"session.updated": 1},
    ("upcoming", "seats", "teacher"): {"session.updated": 1},
    ("over", "agenda", "teacher"): {"session.updated": 1},
    ("over", "agenda", "learner"): {"session.updated": 1},
    # One answer is not enough to decide.
    ("over", "happened", "teacher"): {"reflection.added": 1},
    ("over", "happened", "learner"): {"reflection.added": 1},
    ("over", "did not happen", "teacher"): {"reflection.added": 1},
    ("over", "did not happen", "learner"): {"reflection.added": 1},
    ("completed", "agenda", "teacher"): {"session.updated": 1},
    ("completed", "agenda", "learner"): {"session.updated": 1},
    # Both have already said that it happened, so saying it again changes nothing.
    ("completed", "happened", "teacher"): {},
    ("completed", "happened", "learner"): {},
}


@pytest.mark.parametrize("who", ["teacher", "learner", "other"])
@pytest.mark.parametrize("action", ACTIONS)
@pytest.mark.parametrize("state", STATES)
def test_every_action_on_a_session_in_every_state(
    world: World,
    new_person: NewPerson,
    db: Session,
    clock: Clock,
    state: str,
    action: str,
    who: str,
) -> None:
    [other] = crowd(world, new_person, "Theo")
    people = {"teacher": world.organiser, "learner": world.member, "other": other}
    made = book(world.member, world.organiser, world.space, seats=2)
    path = path_of(world, made)
    if state == "cancelled":
        cancel(db, world.organiser, world.space, made["id"])
    elif state != "upcoming":
        clock.time = AT + 2 * HOUR
        if state != "over":
            for person in (world.organiser, world.member):
                ok(reflect(person, path, state == "completed"))
    version = db.scalar(select(LearningSession.version))
    before, counted = stored(db), events(db)

    calls: dict[str, tuple[str, str, Any]] = {
        "cancel": ("POST", "/cancel", {"version": version}),
        "keep": ("POST", "/keep", None),
        "join": ("POST", "/seats", None),
        "agenda": ("PATCH", "", {"version": version, "agenda": "Joins"}),
        "seats": ("PATCH", "", {"version": version, "seat_count": 3}),
        "happened": ("POST", "/reflections", {"happened": True}),
        "did not happen": ("POST", "/reflections", {"happened": False}),
    }
    method, end, body = calls[action]
    response = people[who].call(method, path + end, body)
    expected = EFFECTS.get((state, action, who))
    if expected is None:
        assert code_of(response)[0] in {403, 404, 409}, response.text
        assert stored(db) == before
    else:
        ok(response)
        assert events(db) - counted == Counter(expected)


@pytest.mark.parametrize(
    ("answers", "status"),
    [
        ({"teacher": True, "a": True}, "completed"),
        ({"a": True, "teacher": True}, "completed"),
        ({"teacher": True, "a": False, "b": True}, "completed"),
        ({"teacher": True, "a": False}, "confirmed"),
        ({"teacher": False, "a": True}, "confirmed"),
        ({"teacher": True}, "confirmed"),
        ({"a": True, "b": True}, "confirmed"),
        ({"teacher": False, "a": False}, "confirmed"),  # The other learner has not answered.
        ({"teacher": False, "a": False, "b": True}, "confirmed"),
        ({"a": False, "b": False, "teacher": False}, "not_held"),
    ],
)
def test_what_the_answers_decide(
    world: World,
    new_person: NewPerson,
    db: Session,
    clock: Clock,
    answers: dict[str, bool],
    status: str,
) -> None:
    [b] = crowd(world, new_person, "Bo")
    people = {"teacher": world.organiser, "a": world.member, "b": b}
    made = book(world.member, world.organiser, world.space, seats=2)
    path = path_of(world, made)
    ok(b.post(f"{path}/seats"))
    clock.time = AT + HOUR - timedelta(seconds=1)
    assert code_of(reflect(world.member, path)) == (409, "not_finished")
    clock.time = AT + HOUR
    for who, happened in answers.items():
        result = ok(reflect(people[who], path, happened))
    assert result["status"] == status
    # If people disagree, everyone taking part can see it.
    conflict = len(set(answers.values())) == 2
    for person in people.values():
        assert ok(person.get(path))["answers_conflict"] == conflict
    decided = events(db)
    assert decided["session.completed"] == (status == "completed")
    assert decided["session.not_held"] == (status == "not_held")


def test_someone_can_correct_their_answer(world: World, clock: Clock, db: Session) -> None:
    path = path_of(world, book(world.member, world.organiser, world.space))
    clock.time = AT + HOUR
    ok(reflect(world.organiser, path, True))
    assert ok(reflect(world.member, path, False))["answers_conflict"]
    done = ok(reflect(world.member, path, True, note="It did after all"))
    assert (done["status"], done["answers_conflict"]) == ("completed", False)
    assert db.scalar(select(func.count()).select_from(Reflection)) == 2
    assert code_of(reflect(world.member, path, False)) == (409, "already_completed")


# --- Levels -----------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("start", "target", "says", "after"),
    [
        (0, 3, 1, [("learn", 1, 3, True)]),
        (1, 3, 1, [("learn", 1, 3, True)]),
        (1, 3, None, [("learn", 1, 3, True)]),
        (0, 2, 2, [("teach", 2, None, False)]),  # Reached. Not offered until they say so.
        (0, 2, 3, [("teach", 3, None, False)]),
    ],
)
def test_a_completed_session_can_raise_a_level(
    world: World, clock: Clock, db: Session, start: int, target: int, says: int, after: Any
) -> None:
    wants(world.member, world.space, "SQL", start, target)
    path = path_of(world, book(world.member, world.organiser, world.space))
    clock.time = AT + HOUR
    ok(reflect(world.member, path, new_level=says))
    ms = MemberSkill
    query = select(ms.direction, ms.level, ms.target_level, ms.open_to_requests).where(
        ms.membership_id == uuid.UUID(world.member.ids["membership"]),
        ms.skill_id == uuid.UUID(skill("SQL")),
    )
    assert [tuple(row)[:3] for row in db.execute(query)] == [("learn", start, target)]
    db.rollback()
    ok(reflect(world.organiser, path))  # Only now is it complete.
    rows = [tuple(row) for row in db.execute(query)]
    assert [(d, a, b) for d, a, b, _ in rows] == [(d, a, b) for d, a, b, _ in after]
    if after[0][0] == "teach":
        assert rows[0][3] is False


def test_only_learners_record_a_level(world: World, clock: Clock) -> None:
    path = path_of(world, book(world.member, world.organiser, world.space))
    clock.time = AT + HOUR
    assert code_of(reflect(world.organiser, path, new_level=3)) == (422, "invalid_level")


# --- Seats ------------------------------------------------------------------------------


def test_joining_an_open_session(world: World, new_person: NewPerson, db: Session) -> None:
    ana, bo, cy = crowd(world, new_person, "Ana", "Bo", "Cy")
    space = world.space
    made = book(world.member, world.organiser, space)
    path = path_of(world, made)
    assert ok(ana.get(f"{space}/sessions/open"))["items"] == []
    assert code_of(ana.post(f"{path}/seats")) == (409, "session_full")

    patch = {"version": made["version"], "seat_count": 2, "notes": "Private to those here"}
    ok(world.organiser.patch(path, patch))
    [shown] = ok(ana.get(f"{space}/sessions/open"))["items"]
    assert (shown["id"], shown["seats_free"]) == (made["id"], 1)
    assert set(shown) == {
        "id", "skill", "teacher", "starts_at", "ends_at", "seat_count", "seats_free",
        "kind",
    }  # fmt: skip
    # Not to those who already take part
    for person in (world.organiser, world.member):
        assert ok(person.get(f"{space}/sessions/open"))["items"] == []

    joined = ok(ana.post(f"{path}/seats"))
    assert {p["display_name"] for p in joined["learners"]} == {"Mina", "Ana"}
    assert code_of(ana.post(f"{path}/seats")) == (409, "already_joined")
    assert code_of(world.organiser.post(f"{path}/seats")) == (409, "own_session")
    assert code_of(bo.post(f"{path}/seats")) == (409, "session_full")
    assert code_of(bo.get(path)) == (404, "not_found")

    # A seat that is given up can be taken again.
    result = cancel(db, ana, space, made["id"])
    assert not result["session_ends"]
    assert code_of(ana.get(path)) == (404, "not_found")
    ok(cy.post(f"{path}/seats"))
    assert db.scalar(select(func.count()).select_from(Seat).where(Seat.status == "active")) == 2


def test_seats_cannot_go_below_those_taken(world: World, new_person: NewPerson) -> None:
    [ana] = crowd(world, new_person, "Ana")
    made = book(world.member, world.organiser, world.space, seats=2)
    path = path_of(world, made)
    joined = ok(ana.post(f"{path}/seats"))
    less = {"version": joined["version"], "seat_count": 1}
    assert code_of(world.organiser.patch(path, less)) == (409, "seats_taken")
    assert code_of(world.member.patch(path, {**less, "seat_count": 3})) == (403, "not_allowed")
    for bad in (0, 4, None):
        assert world.organiser.patch(path, {**less, "seat_count": bad}).status_code == 422


# --- Changes ----------------------------------------------------------------------------


def test_an_out_of_date_change_is_refused_with_the_current_state(world: World, db: Session) -> None:
    made = book(world.member, world.organiser, world.space)
    path = path_of(world, made)
    ok(world.organiser.patch(path, {"version": made["version"], "agenda": "Joins"}))
    before = stored(db)
    late = world.member.patch(path, {"version": made["version"], "agenda": "Indexes"})
    assert code_of(late) == (409, "out_of_date")
    assert late.json()["current"] == ok(world.member.get(path))
    assert late.json()["current"]["agenda"] == "Joins"
    late = world.member.post(f"{path}/cancel", {"version": made["version"]})
    assert code_of(late) == (409, "out_of_date")
    assert stored(db) == before


@pytest.mark.parametrize(
    "link",
    [
        "http://meet.example",
        "javascript:alert(1)",
        "https://",
        "https://a b.example",
        "//x.example",
    ],
)
def test_a_meeting_link_must_be_secure(world: World, link: str) -> None:
    made = book(world.member, world.organiser, world.space)
    patch = {"version": made["version"], "meeting_link": link}
    assert world.organiser.patch(path_of(world, made), patch).status_code == 422


def test_the_link_can_be_set_and_removed(world: World) -> None:
    made = book(world.member, world.organiser, world.space)
    path, link = path_of(world, made), "https://meet.example/abc?x=1"
    set_ = ok(world.organiser.patch(path, {"version": made["version"], "meeting_link": link}))
    assert ok(world.member.get(path))["meeting_link"] == link
    refused = world.member.patch(path, {"version": set_["version"], "meeting_link": None})
    assert code_of(refused) == (403, "not_allowed")
    clear = {"version": set_["version"], "meeting_link": None}
    assert ok(world.organiser.patch(path, clear))["meeting_link"] is None
    # A patch that changes nothing is not a change.
    same = {"version": set_["version"] + 1, "meeting_link": None}
    assert ok(world.organiser.patch(path, same))["version"] == set_["version"] + 1


# --- Cancelling (3.6) -------------------------------------------------------------------


@pytest.mark.parametrize("seed", range(20))
def test_the_preview_names_exactly_those_affected(
    world: World, new_person: NewPerson, db: Session, seed: int
) -> None:
    """Random groups change and are cancelled. `cancel` compares each preview with the rows."""
    rng = random.Random(seed)
    others = crowd(world, new_person, "Ana", "Bo", "Cy")
    made = book(world.member, world.organiser, world.space, seats=3)
    path = path_of(world, made)
    here = [world.member]
    for person in others:
        if len(here) < 3 and rng.random() < 0.7:
            ok(person.post(f"{path}/seats"))
            here.append(person)
    while here:
        teacher_goes = rng.random() < 0.3
        goer = world.organiser if teacher_goes else here.pop(rng.randrange(len(here)))
        result = cancel(db, goer, world.space, made["id"])
        if result["session_ends"]:
            break
    assert result["session_ends"]
    assert involved(db, made["id"]) == set()
    assert events(db)["session.cancelled"] == 1


def test_a_preview_that_is_out_of_date_cannot_be_used(
    world: World, new_person: NewPerson, db: Session
) -> None:
    """Someone joins after the teacher looked, so the teacher has to look again."""
    [ana] = crowd(world, new_person, "Ana")
    made = book(world.member, world.organiser, world.space, seats=2)
    path = path_of(world, made)
    seen = ok(world.organiser.get(f"{path}/cancellation-preview"))
    ok(ana.post(f"{path}/seats"))
    refused = world.organiser.post(f"{path}/cancel", {"version": seen["version"]})
    assert code_of(refused) == (409, "out_of_date")
    assert len(cancel(db, world.organiser, world.space, made["id"])["affected"]) == 2


def test_cancelling_frees_everyones_time(world: World, db: Session) -> None:
    made = book(world.member, world.organiser, world.space)
    cancel(db, world.organiser, world.space, made["id"])
    assert set(db.scalars(select(Booking.status))) == {"released"}
    book(world.member, world.organiser, world.space)  # The same time works again.
    past = ok(world.member.get(f"{world.space}/sessions?when=past"))["items"]
    assert [(s["id"], s["status"]) for s in past] == [(made["id"], "cancelled")]


def test_a_session_that_has_started_cannot_be_cancelled(world: World, clock: Clock) -> None:
    made = book(world.member, world.organiser, world.space)
    clock.time = AT
    path = path_of(world, made)
    assert code_of(world.member.get(f"{path}/cancellation-preview"))[1] == "already_started"
    answer = world.member.post(f"{path}/cancel", {"version": made["version"]})
    assert code_of(answer) == (409, "already_started")


# --- Half a swap (3.8) ------------------------------------------------------------------


@pytest.mark.parametrize("goer", ["teacher", "learner"])
@pytest.mark.parametrize("decision", ["keep", "cancel"])
def test_cancelling_half_a_swap_leaves_the_other(
    world: World, db: Session, goer: str, decision: str
) -> None:
    me, other, space = world.member, world.organiser, world.space
    first, second, _ = swap(me, other, space)  # `other` teaches the first, and I the second.
    ids = [uuid.UUID(second["id"])]

    def half() -> Any:
        db.rollback()
        return [
            sorted(map(repr, db.execute(select(t.__table__).where(column.in_(ids)))))
            for t, column in (
                (LearningSession, LearningSession.id),
                (Seat, Seat.session_id),
                (Booking, Booking.session_id),
            )
        ]

    before = half()
    path = path_of(world, second)
    assert code_of(me.post(f"{path}/keep")) == (409, "nothing_to_decide")
    result = cancel(db, other if goer == "teacher" else me, space, first["id"])
    assert result["other_half_continues"]
    assert half() == before  # Not one column has changed.

    seen = ok(me.get(path))["other_half"]
    assert (seen["status"], seen["decision_needed"]) == ("cancelled", True)
    assert not ok(other.get(path))["other_half"]["decision_needed"]  # Only its teacher decides.
    assert code_of(other.post(f"{path}/keep")) == (403, "not_allowed")
    if decision == "keep":
        assert not ok(me.post(f"{path}/keep"))["other_half"]["decision_needed"]
        ok(me.post(f"{path}/keep"))
        assert events(db)["session.kept"] == 1
        assert ok(other.get(path))["status"] == "confirmed"
    else:
        assert not cancel(db, me, space, second["id"])["other_half_continues"]


def test_a_guest_in_half_a_swap_is_not_told_about_it(world: World, new_person: NewPerson) -> None:
    [ana] = crowd(world, new_person, "Ana")
    first, _, _ = swap(world.member, world.organiser, world.space)
    path = path_of(world, first)
    ok(world.organiser.patch(path, {"version": first["version"], "seat_count": 2}))
    assert ok(ana.post(f"{path}/seats"))["other_half"] is None
    assert not ok(ana.get(f"{path}/cancellation-preview"))["other_half_continues"]


# --- Leaving a space --------------------------------------------------------------------


@pytest.mark.parametrize("how", ["leaves", "is removed"])
def test_leaving_ends_what_was_booked(
    world: World, new_person: NewPerson, db: Session, clock: Clock, how: str
) -> None:
    ana, bo = crowd(world, new_person, "Ana", "Bo")
    space, leaver = world.space, ana
    offers(ana, space, "Figma")
    done = book(world.member, ana, space, AT - 24 * HOUR, name="Figma")
    clock.time = AT - 22 * HOUR
    ok(reflect(ana, path_of(world, done), note="My private note"))
    taught = book(world.member, ana, space, name="Figma", seats=2)
    ok(bo.post(f"{path_of(world, taught)}/seats"))
    shared = book(world.member, world.organiser, space, AT + 2 * HOUR, seats=2)
    ok(ana.post(f"{path_of(world, shared)}/seats"))
    ok(ask(ana, world.organiser, space, AT + 5 * HOUR, message="My private message"))
    ok(ask(bo, ana, space, AT + 5 * HOUR, name="Figma"))
    ok(propose(ana, world.member, space, ("Git", AT + 7 * HOUR), ("Figma", AT + 9 * HOUR)))

    who = ana if how == "leaves" else world.organiser
    path = f"{space}/members/{leaver.ids[space]}"
    preview = ok(who.get(f"{path}/leaving-preview"))
    assert preview == {
        "sessions_cancelled": 1,
        "seats_given_up": 1,
        "people_affected": 3,  # Mina and Bo lose a session, and Olu loses a learner.
        "requests_closed": 4,
    }
    counted = events(db)
    assert who.delete(path).status_code == 204
    recorded = events(db) - counted
    assert recorded == Counter(
        {
            "member.left" if how == "leaves" else "member.removed": 1,
            "session.cancelled": 1,
            "seat.left": 1,
            "request.withdrawn": 3,
            "request.declined": 1,
            "swap.withdrawn": 1,
        }
    )
    # The past stays, without what only they could see.
    assert ok(world.member.get(path_of(world, done)))["teacher"]["display_name"] == "Ana"
    assert set(db.scalars(select(Reflection.note))) == {None}
    assert "My private message" not in set(db.scalars(select(SessionRequest.message)))
    # Those left behind have their time back, and the shared session goes ahead.
    assert ok(world.member.get(path_of(world, taught)))["status"] == "cancelled"
    left = ok(world.organiser.get(path_of(world, shared)))
    assert [p["display_name"] for p in left["learners"]] == ["Mina"]
    user = select(Booking.id).join(LearningSession).where(Booking.status == "active")
    assert len(db.scalars(user.where(LearningSession.starts_at > clock.time)).all()) == 2
    for call in (ana.get(path_of(world, done)), ana.get(f"{space}/requests")):
        assert code_of(call) == (404, "not_found")


def test_a_member_cannot_preview_someone_else_leaving(world: World) -> None:
    path = f"{world.space}/members/{world.organiser.ids['membership']}/leaving-preview"
    assert code_of(world.member.get(path)) == (403, "not_allowed")
    assert code_of(world.organiser.get(path)) == (409, "last_organiser")


def test_a_session_with_someone_who_left_can_still_be_settled(
    world: World, new_person: NewPerson, clock: Clock
) -> None:
    [ana] = crowd(world, new_person, "Ana")
    path = path_of(world, book(world.member, world.organiser, world.space, seats=2))
    ok(ana.post(f"{path}/seats"))
    clock.time = AT + HOUR
    assert ana.delete(f"{world.space}/members/{ana.ids[world.space]}").status_code == 204
    ok(reflect(world.organiser, path, False))
    assert ok(reflect(world.member, path, False))["status"] == "not_held"


# --- What others can see (3.11) ---------------------------------------------------------


def test_organisers_see_counts_and_never_contents(
    world: World, new_person: NewPerson, clock: Clock, app: Any
) -> None:
    ana, bo = crowd(world, new_person, "Ana", "Bo")
    space, secret = world.space, "zebra-secret"
    offers(ana, space, "Figma")
    ok(ask(bo, ana, space, AT + 24 * HOUR, name="Figma", message=secret))
    offers(ana, space, "Rust")
    made = book(bo, ana, space, name="Rust")
    path = path_of(world, made)
    ok(ana.patch(path, {"version": made["version"], "agenda": secret, "notes": secret}))
    ok(propose(ana, world.member, space, ("Git", AT + 3 * HOUR), ("Figma", AT + 5 * HOUR)))
    clock.time = AT + 2 * HOUR
    ok(reflect(ana, path, note=secret))
    ok(reflect(bo, path, note=secret, new_level=3))

    shown = ok(world.organiser.get(f"{space}/organiser/unanswered"))["items"]
    counts = {item["name"]: (item["waiting"], item["expired"]) for item in shown}
    assert counts == {"Figma": (2, 0), "Git": (1, 0)}
    clock.time = AT + 25 * HOUR
    shown = ok(world.organiser.get(f"{space}/organiser/unanswered"))["items"]
    assert {i["name"]: (i["waiting"], i["expired"]) for i in shown} == {
        "Figma": (0, 2), "Git": (0, 1),
    }  # fmt: skip
    clock.time += timedelta(days=30)
    assert ok(world.organiser.get(f"{space}/organiser/unanswered"))["items"] == []

    # Every address that an organiser can read, on every thing that is not theirs
    ids = {
        "{session_id}": made["id"],
        "{membership_id}": ana.ids[space],
        "{space_id}": space.split("/")[-1],
        "{skill_id}": skill("Figma"),
    }
    checked = 0
    for route, methods in app.openapi()["paths"].items():
        if "get" not in methods or "{space_id}" not in route:
            continue
        address = route.removeprefix("/api/v1")
        for name, id_ in ids.items():
            address = address.replace(name, id_)
        text = world.organiser.get(address, params={"to": ana.ids[space]}).text
        assert secret not in text, route
        checked += 1
    assert checked >= 20
    # Nor by those taking part, for reflections
    assert secret not in str(ok(bo.get(path))["answers"])
    assert ok(bo.get(path))["my_reflection"]["note"] == secret
    assert "note" not in ok(ana.get(path))["answers"][0]


def test_no_endpoint_for_organisers_has_a_field_for_contents(app: Any) -> None:
    spec = app.openapi()
    pending = [
        methods["get"]["responses"]["200"]["content"]["application/json"]["schema"]
        for route, methods in spec["paths"].items()
        if "/organiser/" in route
    ]
    assert len(pending) == 2
    fields: set[str] = set()
    while pending:
        part = pending.pop()
        if isinstance(part, dict):
            if "$ref" in part:
                pending.append(spec["components"]["schemas"][part["$ref"].split("/")[-1]])
            fields |= set(part.get("properties", {}))
            pending += part.values()
        elif isinstance(part, list):
            pending += part
    assert fields == {
        "items", "skill_id", "name", "wanted", "offered", "without_match", "waiting", "expired",
    }  # fmt: skip


# --- Lists ------------------------------------------------------------------------------


def test_lists_are_in_pages(world: World, clock: Clock, db: Session) -> None:
    me, teacher, space = world.member, world.organiser, world.space
    ok(teacher.patch(f"{space}/me", {"weekly_limit": 10}))
    for n in range(5):
        book(me, teacher, space, AT + n * HOUR)
    for kind, order in (("sessions?when=upcoming", 1), ("requests?box=sent", -1)):
        seen: list[str] = []
        cursor = ""
        while cursor is not None:
            page = ok(me.get(f"{space}/{kind}&limit=2{cursor and '&cursor=' + cursor}"))
            seen += [item["starts_at"] for item in page["items"]]
            cursor = page["next_cursor"]
        assert seen == sorted(seen)[::order]
        assert len(seen) == 5
    for bad in ("x", "WyJhIiwgImIiXQ=="):
        answer = me.get(f"{space}/sessions?cursor={bad}")
        assert code_of(answer) == (422, "invalid_cursor")
    clock.time = AT + 90 * timedelta(minutes=1)
    upcoming = ok(me.get(f"{space}/sessions"))["items"]
    past = ok(me.get(f"{space}/sessions?when=past"))["items"]
    assert (len(upcoming), len(past)) == (4, 1)


# --- The graph --------------------------------------------------------------------------


def test_links_follow_a_session(world: World, clock: Clock, db: Session) -> None:
    me, teacher, space = world.member, world.organiser, world.space
    wants(me, space, "SQL")

    def states(person: Person, lens: str) -> list[tuple[str, bool]]:
        graph = ok(person.get(f"{space}/graph?lens={lens}"))
        return [(c["state"], c["i_teach"]) for c in graph["connections"]]

    assert states(me, "help_me") == []
    asked = ok(ask(me, teacher, space))
    assert states(me, "help_me") == [("requested", False)]
    assert states(teacher, "help_others") == [("requested", True)]
    made = ok(teacher.post(f"{space}/requests/{asked['id']}/accept"))
    assert states(me, "help_me") == [("confirmed", False)]
    assert states(me, "completed") == []
    clock.time = AT + HOUR
    ok(reflect(me, path_of(world, made)))
    ok(reflect(teacher, path_of(world, made)))
    assert states(me, "help_me") == [("completed", False)]
    graph = ok(teacher.get(f"{space}/graph?lens=completed"))
    assert [p["display_name"] for p in graph["people"]] == ["Mina"]
    ids = (teacher.ids["membership"], me.ids["membership"])
    assert {(link["kind"], link["source"]) for link in graph["links"]} == {
        ("teaches", ids[0]),
        ("learned", ids[1]),
    }


def test_people_in_two_spaces_keep_them_apart(world: World) -> None:
    join(world.stranger, world.member, world.other_space)
    made = book(world.member, world.organiser, world.space)
    other = world.other_space
    assert ok(world.member.get(f"{other}/sessions"))["items"] == []
    assert ok(world.member.get(f"{other}/requests"))["items"] == []
    assert code_of(world.member.get(f"{other}/sessions/{made['id']}")) == (404, "not_found")
