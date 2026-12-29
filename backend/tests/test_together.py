"""Learning together through the API: suggestions, booking, pairs and blocking."""

import uuid
from collections import Counter
from collections.abc import Callable
from datetime import UTC, datetime, time, timedelta
from typing import Any

import pytest
from fastapi import FastAPI
from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from app import clock as app_clock
from app.models import (
    Block,
    LearningSession,
    Membership,
    Recommendation,
    SessionRequest,
    Space,
    User,
)
from benchmark.together.cases import CASES, Case
from benchmark.together.cases import Person as Written
from tests.booking import AT, HOUR, ask, book, cancel, free, limit, offers, ok, propose, when
from tests.conftest import Clock, NewPerson, Person, World, code_of, crowd, skill
from tests.test_concurrency import together as at_once

MINE = "/me/learner-profile"
DAY = timedelta(days=1)


@pytest.fixture(autouse=True)
def fixed(clock: Clock) -> None:
    pass


def learns(
    person: Person, space: str, name: str = "Python", level: int = 0, target: int = 2,
    together: bool = True,
) -> None:  # fmt: skip
    body = {"skill_id": skill(name), "direction": "learn", "level": level, "target_level": target}
    ok(person.post(f"{space}/me/skills", {**body, "study_together": together}))


def speaks(person: Person, *codes: str, comfort: str = "fluent", **more: Any) -> None:
    spoken = [{"code": code, "comfort": comfort} for code in codes]
    ok(person.put(MINE, {"languages": spoken, **more}))


def ask_together(me: Person, other: Person, space: str, at: datetime = AT) -> Any:
    return ask(me, other, space, at, name="Python", kind="together")


def study(me: Person, other: Person, space: str, at: datetime = AT) -> Any:
    asked = ok(ask_together(me, other, space, at))
    return ok(other.post(f"{space}/requests/{asked['id']}/accept"))


def suggestions(person: Person, space: str, relationship: str | None = "any") -> Any:
    end = f"?relationship={relationship}" if relationship else ""
    return ok(person.get(f"{space}/suggestions{end}"))


def shown(answer: Any) -> list[str]:
    return [item["person"]["display_name"] for item in answer["items"]]


def codes(item: Any) -> set[str]:
    return {reason["code"] for reason in item["reasons"] + item["warnings"]}


def people(world: World, new_person: NewPerson, *names: str) -> tuple[Person, ...]:
    return tuple(crowd(world, new_person, *names))


def make_pair(db: Session, a: Person, b: Person) -> str:
    """A private pair, as agreeing to a contact creates it."""
    space = Space(name="Pair", time_zone="UTC", kind="pair")
    db.add(space)
    db.flush()
    path = f"/spaces/{space.id}"
    for person in (a, b):
        user = db.scalars(select(User).where(User.email == person.email)).one()
        row = Membership(user_id=user.id, space_id=space.id)
        db.add(row)
        db.flush()
        person.ids[path] = str(row.id)
    db.commit()
    return path


def block(db: Session, a: Person, b: Person) -> None:
    ids = dict(tuple(row) for row in db.execute(select(User.email, User.id)))
    db.add(Block(blocker_id=ids[a.email], blocked_id=ids[b.email]))
    db.commit()


# --- The 20 written cases (C7) ------------------------------------------------------------


def enter(person: Person, space: str, p: Written) -> None:
    for name, level in p.teaches.items():
        offers(person, space, name, level=level)
    for name, (level, target) in p.learns.items():
        learns(person, space, name, level, target, together=p.together)
    for name in p.goals:
        ok(person.post(f"{space}/me/goals", {"text": "Mine", "skill_id": skill(name)}))
    if p.free:
        free(person, space, *p.free, zone=p.zone)
    ok(person.patch("/me", {"time_zone": p.zone}))
    limit(person, space, p.limit)
    college = None
    if p.institution:
        body = {"name": p.institution, "country_code": "IN"}
        college = ok(person.post("/institutions", body))["id"]
    spoken = [{"code": code, "comfort": comfort} for code, comfort in p.languages.items()]
    if spoken or p.department or college:
        body = {"languages": spoken, "department": p.department, "institution_id": college}
        ok(person.put(MINE, body))


@pytest.mark.parametrize("case", CASES, ids=lambda c: c.id)
def test_written_cases(world: World, new_person: NewPerson, clock: Clock, case: Case) -> None:
    clock.time = datetime.combine(case.week, time(9), UTC)
    space = world.space
    everyone = dict(zip(case.people, people(world, new_person, *case.people), strict=True))
    for name, p in case.people.items():
        enter(everyone[name], space, p)
        for n in range(p.busy):  # Sessions with someone who is not part of the case
            taught = next(iter(p.teaches))
            book(world.organiser, everyone[name], space, clock.time + (n + 1) * DAY, name=taught)
    answer = suggestions(everyone["me"], space, case.show)
    assert shown(answer) == [s.name for s in case.expect]
    assert {gap["skill"]["name"] for gap in answer["gaps"]} == set(case.gaps)
    for item, expected in zip(answer["items"], case.expect, strict=True):
        assert item["relationship"] == expected.relationship
        assert (item["exchange"], item["related"]) == (expected.exchange, expected.related)
        assert set(expected.says) <= codes(item)
        assert not codes(item) & set(expected.never)
        if expected.times is not None:
            times = [t for reason in item["reasons"] for t in reason["times"]]
            assert [(t["weekday"], t["start"], t["end"]) for t in times] == [*expected.times]
    if case.id == "20":
        usual = suggestions(everyone["me"], space, None)["items"]
        assert [{**i, "exchange": False} for i in answer["items"]] == usual


# --- Suggestions --------------------------------------------------------------------------


def test_without_a_relationship_nothing_new_has_any_effect(
    world: World, new_person: NewPerson, db: Session
) -> None:
    """Criterion C1."""
    space, me = world.space, world.member
    ana, bo, kai = people(world, new_person, "Ana", "Bo", "Kai")
    for person in (ana, bo):
        offers(person, space, "Python", level=2)
    for person in (me, kai):
        learns(person, space, together=False)
    before = suggestions(me, space, None)
    first = {"relationship": "mentor", "exchange": False}
    assert all(first.items() <= item.items() for item in before["items"])
    assert (before["hidden_by_language"], before["rule_version"]) == (0, "1")

    best = {"Ana": ana, "Bo": bo}[shown(before)[0]]
    speaks(me, "kn", only_shared_language=True)
    speaks(best, "de")
    for person in (me, kai):
        [row] = ok(person.get(f"{space}/me/skills"))["items"]
        ok(person.patch(f"{space}/me/skills/{row['id']}", {"study_together": True}))
    db.execute(text("UPDATE memberships SET preferred_relationship = 'together'"))
    db.commit()
    assert suggestions(me, space, None) == before
    assert shown(suggestions(me, space)) != shown(before)


def test_a_preference_decides_what_comes_first(
    world: World, new_person: NewPerson, db: Session
) -> None:
    space, me = world.space, world.member
    ana, kai, yara = people(world, new_person, "Ana", "Kai", "Yara")
    offers(ana, space, "Python")
    for person in (me, kai, yara):
        learns(person, space)

    def kinds() -> list[str]:
        return [item["relationship"] for item in suggestions(me, space)["items"]]

    assert kinds() == ["mentor", "together", "together"]
    db.execute(
        text("UPDATE memberships SET preferred_relationship = 'together' WHERE id = :id"),
        {"id": me.ids[space]},
    )
    db.commit()
    assert kinds() == ["together", "together", "mentor"]
    assert shown(suggestions(me, space, "mentor")) == ["Ana"]
    assert set(shown(suggestions(me, space, "together"))) == {"Kai", "Yara"}
    answer = suggestions(me, space)
    assert answer["rule_version"] == "1+t1+c1"
    assert code_of(me.get(f"{space}/suggestions?relationship=friend"))[0] == 422


def test_a_beginner_is_told_the_level_of_another_beginner(
    world: World, new_person: NewPerson
) -> None:
    [kai] = people(world, new_person, "Kai")
    for person in (world.member, kai):
        learns(person, world.space)
        speaks(person, "kn", interests=["games"])
    [item] = suggestions(world.member, world.space, "together")["items"]
    said = {r["code"]: r for r in item["reasons"]}
    assert said["same_level"]["levels"] == 0
    assert said["both_learning"]["skills"] == [{"id": skill("Python"), "name": "Python"}]
    assert said["shared_language"]["languages"] == ["kn"]
    assert said["shared_interest"]["interests"] == ["games"]


def test_only_people_who_share_a_language(world: World, new_person: NewPerson) -> None:
    space, me = world.space, world.member
    ana, bo, cy = people(world, new_person, "Ana", "Bo", "Cy")
    learns(me, space)
    for person in (ana, bo, cy):
        offers(person, space, "Python")
    speaks(ana, "kn", comfort="conversational")
    speaks(bo, "de")
    ok(me.put(MINE, {"only_shared_language": True}))
    assert len(suggestions(me, space)["items"]) == 3  # Nothing to compare with yet
    speaks(me, "kn", only_shared_language=True)
    answer = suggestions(me, space)
    assert (shown(answer), answer["total"], answer["hidden_by_language"]) == (["Ana"], 1, 2)
    assert "partly_shared_language" in {r["code"] for r in answer["items"][0]["warnings"]}
    # Someone who hides their profile looks the same as someone who entered nothing.
    speaks(me, "kn")
    speaks(bo, "de", show_in_communities=False)
    said = {i["person"]["display_name"]: codes(i) for i in suggestions(me, space)["items"]}
    assert "language_not_listed" in said["Bo"] & said["Cy"]


def test_someone_who_only_teaches_can_look_around(world: World, new_person: NewPerson) -> None:
    space, elena = world.space, world.member
    [ibrahim] = people(world, new_person, "Ibrahim")
    offers(elena, space, "Java")
    learns(ibrahim, space, "Java")
    for kind in ("any", "mentor", "together", "exchange"):
        answer = suggestions(elena, space, kind)
        assert (answer["items"], answer["total"]) == ([], 0)
        assert "add_skills_to_learn" in answer["hints"]
    helped = ok(elena.get(f"{space}/graph?lens=help_others"))
    assert [p["display_name"] for p in helped["people"]] == ["Ibrahim"]


def test_both_kinds_are_remembered_without_private_facts(
    world: World, new_person: NewPerson, db: Session
) -> None:
    space, me = world.space, world.member
    ana, kai = people(world, new_person, "Ana", "Kai")
    offers(ana, space, "Python")
    for person in (me, kai):
        learns(person, space)
        speaks(person, "kn")
    speaks(ana, "kn")
    suggestions(me, space, None)
    suggestions(me, space)
    query = select(Recommendation).order_by(Recommendation.kind)
    first, second = db.scalars(query)
    assert (first.kind, first.rule_version) == ("helper", "1")
    assert (second.kind, second.rule_version) == ("together", "t1")
    assert "shared_language" not in {r["code"] for r in first.reasons}
    assert "kn" not in str(second.reasons)
    seen = [first.created_at, second.created_at]
    suggestions(me, space)
    suggestions(me, space, None)
    db.expire_all()
    assert [row.created_at for row in db.scalars(query)] == seen  # Nothing changed, so not again.


# --- Two beginners, from the first look to the end (C11) ---------------------------------


def test_two_beginners_finish_a_session(
    world: World, new_person: NewPerson, clock: Clock, db: Session
) -> None:
    space = world.space
    kai, yara = people(world, new_person, "Kai", "Yara")
    for person in (kai, yara):
        learns(person, space)
        free(person, space, (2, "18:00", "20:00"))
    [found] = suggestions(kai, space)["items"]
    body = {
        "to": found["person"]["id"],
        **when(name="Python"),
        "kind": found["relationship"],
        "message": "Shall we start together?",
    }
    asked = ok(kai.post(f"{space}/requests", body))
    assert (asked["kind"], asked["teacher_id"]) == ("together", yara.ids[space])
    graph = ok(kai.get(f"{space}/graph"))
    assert ok(yara.get(f"{space}/waiting"))["to_answer"] == 1

    made = ok(yara.post(f"{space}/requests/{asked['id']}/accept"))
    path = f"{space}/sessions/{made['id']}"
    for person in (kai, yara):
        mine = ok(person.get(path))
        assert (mine["kind"], mine["i_teach"], mine["seat_count"]) == ("together", False, 1)
        [connection] = ok(person.get(f"{space}/graph?lens=completed"))["connections"] or [None]
        assert connection is None
    assert graph["me"]["display_name"] == "Kai"

    linked = {"version": 1, "meeting_link": "https://example.com/room", "agenda": "Variables"}
    assert code_of(kai.patch(path, linked)) == (403, "not_allowed")
    ok(yara.patch(path, linked))
    more = yara.patch(path, {"version": 2, "seat_count": 2})
    assert code_of(more) == (403, "not_allowed")
    assert ok(world.member.get(f"{space}/sessions/open"))["items"] == []

    clock.time = AT + 2 * HOUR
    ok(kai.post(f"{path}/reflections", {"happened": True, "new_level": 1}))
    done = ok(yara.post(f"{path}/reflections", {"happened": True, "new_level": 2}))
    assert (done["status"], done["i_teach"], done["my_reflection"]["new_level"]) == (
        "completed", False, 2,
    )  # fmt: skip
    levels = {
        person.email: [
            (row["direction"], row["level"])
            for row in ok(person.get(f"{space}/me/skills"))["items"]
        ]
        for person in (kai, yara)
    }  # fmt: skip
    assert levels == {kai.email: [("learn", 1)], yara.email: [("teach", 2)]}
    for person in (kai, yara):
        view = ok(person.get(f"{space}/graph?lens=completed"))
        assert {link["kind"] for link in view["links"]} == {"learned"}
        [connection] = view["connections"]
        assert (connection["i_teach"], connection["kind"]) == (False, "together")


def test_it_is_not_a_teaching_session(world: World, new_person: NewPerson) -> None:
    space = world.space
    ana, kai, me = people(world, new_person, "Ana", "Kai", "Me")
    offers(ana, space, "SQL")
    limit(ana, space, 1)
    for person in (ana, kai):
        learns(person, space)
    study(kai, ana, space)
    made = book(me, ana, space, AT + 2 * HOUR)  # Her one place for teaching is still free.
    assert (made["kind"], made["i_teach"]) == ("teach", True)
    late = AT + 5 * HOUR
    assert code_of(ask(me, ana, space, late)) == (409, "week_full")


def test_both_must_have_agreed(world: World, new_person: NewPerson) -> None:
    space = world.space
    kai, yara = people(world, new_person, "Kai", "Yara")
    refused = (409, "not_together")
    assert code_of(ask_together(kai, yara, space)) == refused
    learns(kai, space)
    assert code_of(ask_together(kai, yara, space)) == refused
    learns(yara, space, together=False)
    assert code_of(ask_together(kai, yara, space)) == refused
    assert code_of(ask(kai, yara, space, name="Python")) == (409, "not_offered")
    [row] = ok(yara.get(f"{space}/me/skills"))["items"]
    ok(yara.patch(f"{space}/me/skills/{row['id']}", {"study_together": True}))
    ok(ask_together(kai, yara, space))
    assert code_of(ask_together(kai, yara, space, AT + HOUR)) == (409, "already_asked")


def test_another_time_makes_the_first_person_the_host(world: World, new_person: NewPerson) -> None:
    space = world.space
    kai, yara = people(world, new_person, "Kai", "Yara")
    for person in (kai, yara):
        learns(person, space)
    asked = ok(ask_together(kai, yara, space))
    body = {"starts_at": (AT + DAY).isoformat()}
    other = ok(yara.post(f"{space}/requests/{asked['id']}/counter", body))
    assert (other["kind"], other["teacher_id"]) == ("together", kai.ids[space])
    made = ok(kai.post(f"{space}/requests/{other['id']}/accept"))
    assert (made["kind"], made["teacher"]["display_name"]) == ("together", "Kai")


@pytest.mark.parametrize("who", ["host", "other"])
def test_either_can_cancel_and_the_other_finds_someone_else(
    world: World, new_person: NewPerson, db: Session, who: str
) -> None:
    space = world.space
    kai, yara, zoe, ana = people(world, new_person, "Kai", "Yara", "Zoe", "Ana")
    for person in (kai, yara, zoe):
        learns(person, space)
        free(person, space, (2, "17:00", "21:00"))
    offers(ana, space, "Python")
    free(ana, space, (2, "17:00", "21:00"))
    made = study(kai, yara, space)
    leaver, left = (yara, kai) if who == "host" else (kai, yara)
    result = cancel(db, leaver, space, made["id"])
    assert result["session_ends"]
    assert [p["id"] for p in result["affected"]] == [left.ids[space]]
    path = f"{space}/sessions/{made['id']}/replacements"
    items = ok(left.get(path))["items"]
    assert [(i["person"]["display_name"], i["relationship"]) for i in items] == [
        ("Zoe", "together"), ("Ana", "mentor"),
    ]  # fmt: skip
    assert not any(i["time_changes"] for i in items)
    assert ok(left.get(f"{space}/waiting"))["cancelled_on_you"] == 1
    # The one who left either sees nothing of it, or is told that it does not concern them.
    assert leaver.get(path).status_code in {404, 409}
    # Zoe has three others near that time, so she is offered on a later day.
    for n in range(3):
        study(left, zoe, space, AT + DAY + n * 2 * HOUR)
    later = ok(left.get(path))["items"]
    assert all(i["time_changes"] for i in later if i["relationship"] == "together")
    for i in later:
        if i["relationship"] == "together":
            begins = datetime.fromisoformat(i["starts_at"])
            ok(ask_together(left, zoe, space, begins))


# --- At most three in seven days ---------------------------------------------------------


def test_a_fourth_session_in_seven_days_is_refused(
    world: World, new_person: NewPerson, clock: Clock
) -> None:
    space = world.space
    kai, yara, zoe = people(world, new_person, "Kai", "Yara", "Zoe")
    for person in (kai, yara, zoe):
        learns(person, space)
    waiting = ok(ask_together(zoe, kai, space, AT + 4 * DAY))
    for n in range(3):
        study(kai, yara, space, AT + n * DAY)
    for me, other in ((kai, zoe), (zoe, kai)):  # Either of them being full is enough.
        assert code_of(ask_together(me, other, space, AT + 3 * DAY)) == (409, "week_full")
        assert code_of(ask_together(me, other, space, AT + 7 * DAY - HOUR)) == (409, "week_full")
        assert "Kai" not in shown(suggestions(zoe, space, "together"))
        assert suggestions(kai, space, "together")["items"] == []
    refused = kai.post(f"{space}/requests/{waiting['id']}/accept")
    assert code_of(refused) == (409, "week_full")
    study(kai, zoe, space, AT + 7 * DAY)  # Exactly seven days after the first
    clock.time = AT + 2 * HOUR  # The first is over, so three are ahead and still no more fit.
    assert code_of(ask_together(zoe, kai, space, AT + 3 * DAY)) == (409, "week_full")


@pytest.mark.parametrize("_", range(5))
def test_simultaneous_answers_cannot_pass_the_limit(
    world: World, new_person: NewPerson, db: Session, _: int
) -> None:
    space = world.space
    kai, *others = people(world, new_person, "Kai", "A", "B", "C", "D", "E")
    for person in (kai, *others):
        learns(person, space)
    asked = [
        ok(ask_together(kai, other, space, AT + n * 2 * HOUR)) for n, other in enumerate(others)
    ]
    calls = [
        lambda o=o, r=r: o.post(f"{space}/requests/{r['id']}/accept")
        for o, r in zip(others, asked, strict=True)
    ]
    assert Counter(at_once(*calls)) == {201: 3, 409: 2}
    assert db.scalar(select(func.count()).select_from(LearningSession)) == 3


# --- Private pairs -----------------------------------------------------------------------


@pytest.fixture
def pair(world: World, new_person: NewPerson, db: Session) -> tuple[str, Person, Person]:
    a, b = new_person("Tara"), new_person("Lukas")
    return make_pair(db, a, b), a, b


def test_in_a_pair_learning_the_same_skill_is_enough(pair: tuple[str, Person, Person]) -> None:
    space, a, b = pair
    learns(a, space, together=False)
    assert code_of(ask_together(a, b, space)) == (409, "not_together")
    learns(b, space, together=False)
    assert shown(suggestions(a, space)) == ["Lukas"]
    assert study(a, b, space)["kind"] == "together"


GOOD = [
    "https://meet.jit.si/Peerloom-3f9a",
    "https://meet.google.com/abc-defg-hij",
    "https://us02web.zoom.us/j/123?pwd=a",
    "https://teams.microsoft.com/l/meetup-join/1",
    "https://teams.live.com/meet/1",
    "https://MEET.jit.si/Room",
]
BAD = [
    "https://example.com/meet.jit.si/",
    "https://meet.jit.si.example.com/room",
    "https://meet.jit.si@example.com/room",
    "https://example.com\\@meet.jit.si/room",
    "https://user:pass@meet.jit.si/room",
    "https://meet.jit.si:8443/room",
    "https://meet.jit.si",
    "https://evilzoom.us/j/1",
    "https://example.com/?next=https://x.zoom.us/j/1",
    "https://example.com#.zoom.us/j/1",
    "https://a.zoom.us\\.example.com/",
]


def test_links_in_a_pair_lead_only_to_known_services(
    pair: tuple[str, Person, Person], world: World, new_person: NewPerson
) -> None:
    """Criterion C24."""
    space, a, b = pair
    offers(b, space, "SQL")
    made = book(a, b, space)
    path, version = f"{space}/sessions/{made['id']}", made["version"]
    for link in GOOD:
        changed = ok(b.patch(path, {"version": version, "meeting_link": link}))
        assert changed["meeting_link"] == link
        version = changed["version"]
    for link in BAD:
        refused = b.patch(path, {"version": version, "meeting_link": link})
        assert code_of(refused) == (422, "link_not_allowed"), link
    ok(b.patch(path, {"version": version, "meeting_link": None}))

    offers(world.organiser, world.space, "SQL")
    usual = book(world.member, world.organiser, world.space)
    body = {"version": 1, "meeting_link": "https://example.com/room"}
    ok(world.organiser.patch(f"{world.space}/sessions/{usual['id']}", body))


def test_limits_cover_all_pairs_of_one_person(
    world: World, new_person: NewPerson, db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    ben, *others = [new_person(name) for name in ("Ben", "A", "B", "C")]
    pairs = [make_pair(db, ben, other) for other in others]
    for space, other in zip(pairs, others, strict=True):
        offers(ben, space, "SQL")
        limit(ben, space, 2)
        learns(other, space, "SQL", together=False)
        learns(ben, space, together=False)
        learns(other, space, together=False)
    book(others[0], ben, pairs[0])
    book(others[1], ben, pairs[1], AT + 2 * HOUR)
    full = (409, "week_full")
    assert code_of(ask(others[2], ben, pairs[2], AT + 4 * HOUR)) == full
    assert suggestions(others[2], pairs[2], "mentor")["items"] == []
    # A community has its own limit.
    [cy] = people(world, new_person, "Cy")
    code = ok(world.organiser.post(f"{world.space}/invites", {}))["code"]
    ben.ids[world.space] = ok(ben.post("/invites/accept", {"code": code}))["my_membership_id"]
    offers(ben, world.space, "SQL")
    ok(ask(cy, ben, world.space, AT + 6 * HOUR))

    for n, (space, other) in enumerate(zip(pairs, others, strict=True)):
        study(other, ben, space, AT + DAY + n * 2 * HOUR)
    assert code_of(ask_together(others[0], ben, pairs[0], AT + 2 * DAY)) == full

    monkeypatch.setattr("app.sessions.asking.MAX_WAITING", 2)
    far = AT + 20 * DAY
    for space, other in zip(pairs[:2], others[:2], strict=True):
        ok(ask_together(ben, other, space, far))
    third = ask_together(ben, others[2], pairs[2], far)
    assert code_of(third) == (409, "too_many_requests")


@pytest.mark.parametrize("_", range(5))
def test_answers_in_two_pairs_at_once_respect_one_limit(
    new_person: NewPerson, db: Session, _: int
) -> None:
    ben, a, b = new_person("Ben"), new_person("A"), new_person("B")
    pairs = [make_pair(db, ben, other) for other in (a, b)]
    calls: list[Callable[[], Any]] = []
    for n, (space, other) in enumerate(zip(pairs, (a, b), strict=True)):
        offers(ben, space, "SQL")
        limit(ben, space, 1)
        asked = ok(ask(other, ben, space, AT + n * 2 * HOUR))
        calls.append(lambda s=space, r=asked: ben.post(f"{s}/requests/{r['id']}/accept"))
    assert sorted(at_once(*calls)) == [201, 409]


# --- Blocking ---------------------------------------------------------------------------


@pytest.mark.parametrize("by", ["me", "them"])
def test_people_who_blocked_each_other_never_meet_here(
    world: World, new_person: NewPerson, db: Session, by: str
) -> None:
    space, me = world.space, world.member
    ana, kai, guest = people(world, new_person, "Ana", "Kai", "Guest")
    offers(ana, space, "SQL", "Python")
    offers(me, space, "Git")
    learns(ana, space, "Git", together=False)
    for person in (me, kai):
        learns(person, space)
    asked = ok(ask(me, ana, space, AT + 5 * DAY))
    swap = ok(propose(me, ana, space, ("Python", AT + 6 * DAY), ("Git", AT + 7 * DAY)))
    opened = book(guest, ana, space, seats=2)
    assert set(shown(suggestions(me, space))) == {"Ana", "Kai"}
    seats = ok(me.get(f"{space}/sessions/open"))["items"]
    assert [s["id"] for s in seats] == [opened["id"]]

    for other in (ana, kai):
        block(db, *((me, other) if by == "me" else (other, me)))
    for kind in (None, "any", "mentor", "together", "exchange"):
        assert suggestions(me, space, kind)["items"] == []
    gaps = suggestions(me, space)["gaps"]
    assert [gap["teachers"] for gap in gaps] == [0]
    for lens in ("help_me", "help_others", "completed"):
        view = ok(me.get(f"{space}/graph?lens={lens}"))
        assert (view["people"], view["connections"]) == ([], [])
    path = me.get(f"{space}/graph/path?to={ana.ids[space]}")
    assert code_of(path) == (404, "not_found")
    assert ok(me.get(f"{space}/sessions/open"))["items"] == []
    assert code_of(me.post(f"{space}/sessions/{opened['id']}/seats")) == (404, "not_found")

    refused = (409, "not_offered")
    assert code_of(ask(me, ana, space, AT + 8 * DAY)) == refused
    assert (
        code_of(propose(me, ana, space, ("SQL", AT + 9 * DAY), ("Git", AT + 10 * DAY))) == refused
    )
    assert code_of(ask_together(me, kai, space)) == (409, "not_together")
    # What was waiting can no longer be agreed to, only closed.
    waiting = f"{space}/requests/{asked['id']}"
    assert code_of(ana.post(f"{waiting}/accept")) == refused
    body = {"starts_at": (AT + 11 * DAY).isoformat()}
    assert code_of(ana.post(f"{waiting}/counter", body)) == refused
    assert code_of(ana.post(f"{space}/swaps/{swap['id']}/accept")) == refused
    ok(ana.post(f"{waiting}/decline"))
    # An organiser's counts are about the whole space, so they do not depend on who asks.
    block(db, world.organiser, guest)
    block(db, world.organiser, ana)
    counts = ok(world.organiser.get(f"{space}/organiser/gaps"))["items"]
    assert {c["name"]: c["offered"] for c in counts}["SQL"] == 1


def test_a_session_with_someone_blocked_in_a_seat_is_not_offered(
    world: World, new_person: NewPerson, db: Session
) -> None:
    space, me = world.space, world.member
    ana, guest = people(world, new_person, "Ana", "Guest")
    offers(ana, space, "SQL")
    made = book(guest, ana, space, seats=3)
    block(db, guest, me)
    assert ok(me.get(f"{space}/sessions/open"))["items"] == []
    assert code_of(me.post(f"{space}/sessions/{made['id']}/seats")) == (404, "not_found")
    assert db.scalar(select(func.count()).select_from(SessionRequest)) == 1


# --- Deleting an account (D83) ----------------------------------------------------------


def test_meeting_links_of_a_deleted_teacher_are_cleared(
    world: World, new_person: NewPerson, db: Session, clock: Clock
) -> None:
    from tests.conftest import PASSWORD

    space = world.space
    ana, me = people(world, new_person, "Ana", "Me")
    offers(ana, space, "SQL")
    offers(me, space, "Git")
    made = book(me, ana, space)
    kept = book(ana, me, space, AT + 2 * HOUR, name="Git")
    for person, row in ((ana, made), (me, kept)):
        body = {"version": 1, "meeting_link": f"https://example.com/{person.ids[space]}"}
        ok(person.patch(f"{space}/sessions/{row['id']}", body))
    clock.time = AT + 5 * HOUR
    for person in (ana, me):
        for row in (made, kept):
            ok(person.post(f"{space}/sessions/{row['id']}/reflections", {"happened": True}))
    # She had left the community before, so the link is not found through a membership she has.
    assert ana.delete(f"{space}/members/{ana.ids[space]}").status_code == 204
    assert ok(me.get(f"{space}/sessions/{made['id']}"))["meeting_link"]
    assert ana.post("/me/delete", {"current_password": PASSWORD}).status_code == 204
    assert ok(me.get(f"{space}/sessions/{made['id']}"))["meeting_link"] is None
    assert ok(me.get(f"{space}/sessions/{kept['id']}"))["meeting_link"]


def test_the_ranking_and_the_booking_use_the_same_clock(app: FastAPI) -> None:
    assert app_clock.now() == datetime(2027, 1, 11, 9, 0, tzinfo=UTC)
    assert uuid.UUID(skill("Python"))
