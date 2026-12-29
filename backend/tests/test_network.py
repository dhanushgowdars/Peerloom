"""Criteria C14, C16 to C22 and C32: opt-in discovery, contacts, pairs, blocking and reports."""

import uuid
from collections.abc import Callable
from datetime import timedelta
from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from app import cli
from app.main import create_app
from app.models import (
    Base,
    Block,
    Contact,
    DiscoveryProfile,
    DiscoverySkill,
    Event,
    LearningSession,
    MemberSkill,
    Report,
    Space,
    User,
)
from app.network import pool
from app.ratelimit import LIMITS
from tests.booking import AT, HOUR, ask, book, ok, wants
from tests.conftest import PASSWORD, Clock, NewPerson, Person, World, code_of, make_settings, skill
from tests.strangers import (
    HIDDEN,
    about,
    as_guests,
    connect,
    contact,
    found,
    learn,
    make_new,
    opt_in,
    profile,
    teach,
    user_id,
    zone,
)

DELETE = {"current_password": PASSWORD}
MISSING = str(uuid.UUID(int=0))


@pytest.fixture(autouse=True)
def fixed_clock(clock: Clock) -> Clock:
    return clock


@pytest.fixture
def ana(new_person: NewPerson) -> Person:
    person = new_person("Anasecretname")
    opt_in(person, "Ana", learn("SQL"))
    return person


@pytest.fixture
def ben(new_person: NewPerson) -> Person:
    person = new_person("Bensecretname")
    opt_in(person, "Ben", teach("SQL"))
    return person


# --- My profile -------------------------------------------------------------------------


def test_discovery_is_off_until_it_is_switched_on(new_person: NewPerson, ben: Person) -> None:
    mina = new_person("Mina")
    assert ok(mina.get("/me/discovery")) == {
        "on": False, "available": True, "public_name": "Mina",
        "show": dict.fromkeys(HIDDEN, False), "usual_times": [], "skills": [],
    }  # fmt: skip
    for path in ("/discover", f"/discover/{ben.ids['public']}", f"/discover/{MISSING}"):
        assert code_of(mina.get(path)) == (403, "discovery_closed")
    assert code_of(contact(mina, ben)) == (403, "discovery_closed")
    sam = new_person("Sam")
    opt_in(sam, "Sam", learn("SQL"))
    assert found(sam) == ["Ben"]


def test_switching_on_changing_and_off(ana: Person, ben: Person, db: Session) -> None:
    saved = ok(ana.get("/me/discovery"))
    assert (saved["on"], saved["public_name"]) == (True, "Ana")
    assert saved["skills"] == [
        {
            "skill": {"id": skill("SQL"), "name": "SQL"}, "direction": "learn", "level": 0,
            "target_level": 2, "study_together": False,
        }
    ]  # fmt: skip
    first = ben.ids["public"]
    ok(ben.put("/me/discovery", profile("Benny", teach("SQL"), times="1_night 0_morning")))
    assert found(ana) == ["Benny"]
    assert ok(ben.get("/me/discovery"))["usual_times"] == ["0_morning", "1_night"]
    assert ana.get(f"/discover/{first}").status_code == 200  # The same id after a change
    assert ben.delete("/me/discovery").status_code == 204
    assert ben.delete("/me/discovery").status_code == 204
    assert found(ana) == []
    assert code_of(ana.get(f"/discover/{first}")) == (404, "not_found")
    assert db.scalar(select(func.count()).select_from(DiscoverySkill)) == 1
    assert opt_in(ben, "Ben", teach("SQL")) != first


@pytest.mark.parametrize(
    "name",
    ["see evil.com", "https://x.y", "me@home", "call 98765 43210", "www.me", "9-8-7-6-5-4-3"],
)
def test_a_public_name_cannot_lead_elsewhere(new_person: NewPerson, name: str) -> None:
    response = new_person().put("/me/discovery", profile(name, teach()))
    assert code_of(response) == (422, "invalid_input")


def test_ordinary_names_are_accepted(new_person: NewPerson) -> None:
    person = new_person()
    for name in ("Dr. Kumar", "J.R. O'Neil-Smith", "ಅನಿತಾ", "Li 2004"):
        ok(person.put("/me/discovery", profile(name, teach())))


@pytest.mark.parametrize(
    "skills",
    [
        [],
        [teach(), teach()],
        [teach(level=0)],
        [learn(level=2, target=2)],
        [{**teach(), "study_together": True}],
        [learn(name) for name in ["SQL"]] * 21,
    ],
)
def test_skills_that_do_not_fit(new_person: NewPerson, skills: list[Any]) -> None:
    response = new_person().put("/me/discovery", profile("A", *skills))
    assert code_of(response) == (422, "invalid_input")


def test_a_communitys_own_skill_cannot_be_published(world: World) -> None:
    own = world.organiser.post(f"{world.space}/skills", {"name": "Welding", "area": "Making"})
    for id_ in (own.json()["id"], MISSING):
        body = profile("Olu", {**teach(), "skill_id": id_})
        assert code_of(world.organiser.put("/me/discovery", body)) == (422, "unknown_skill")
        opt_in(world.member, "Mina", learn())
        search = world.member.get("/discover", params={"skill_id": id_})
        assert code_of(search) == (422, "unknown_skill")


def test_a_server_without_discovery(app: FastAPI, ana: Person, ben: Person) -> None:
    pending = ok(contact(ana, ben))["id"]
    off = create_app(make_settings(discovery=False))
    for person in (ana, ben):
        person.client = TestClient(off, cookies=person.client.cookies)
    assert ok(ana.get("/me/discovery"))["available"] is False
    refused = [
        ana.put("/me/discovery", profile("A", teach())),
        ana.get("/discover"),
        ana.get(f"/discover/{ben.ids['public']}"),
        contact(ana, ben),
        ben.post(f"/contacts/{pending}/accept"),
    ]
    assert {code_of(response) for response in refused} == {(403, "discovery_off")}
    # Leaving still works.
    assert ok(ben.post(f"/contacts/{pending}/decline"))["status"] == "declined"
    assert ana.delete("/me/discovery").status_code == 204
    off.state.engine.dispose()


def test_a_production_server_refuses_discovery() -> None:
    with pytest.raises(ValueError, match="Discovery cannot be used in production"):
        make_settings(
            environment="production", allowed_origins=["https://p.example"], discovery=True
        )


# --- Searching --------------------------------------------------------------------------


def test_what_a_search_returns_exactly(ana: Person, ben: Person, db: Session) -> None:
    """Criterion C17. Every field is compared, so a new one cannot slip in."""
    about(db, ben, country_code="DE", city="Berlin", languages={"de": "fluent", "en": "fluent"},
          institution="TU", department="cse", semester=3, interests=["chess"])  # fmt: skip
    about(db, ana, languages={"en": "comfortable"})
    zone(ben, "Europe/Berlin")
    zone(ana, "Asia/Kolkata")
    everything = " ".join(HIDDEN)
    opt_in(ana, "Ana", learn("SQL"), teach("Git"), times="1_evening 2_evening")
    opt_in(ben, "Ben", teach("SQL"), learn("Git"), show=everything, times="1_evening")
    answer = ok(ana.get("/discover"))
    item = answer.pop("items")
    assert answer == {
        "pool_limited": False, "more": False, "wider": None, "time_zone": "Asia/Kolkata",
    }  # fmt: skip
    sql, git = ({"id": skill(name), "name": name} for name in ("SQL", "Git"))
    empty: dict[str, Any] = {
        "skills": [], "levels": None, "goals": [], "times": [], "languages": [], "interests": [],
    }  # fmt: skip
    evening = {"weekday": 1, "start": "17:00", "end": "22:00", "minutes": 300}
    assert item == [
        {
            "person": {"id": ben.ids["public"], "display_name": "Ben", "portrait": None},
            "relationship": "mentor",
            "exchange": True,
            "wanted": sql,
            "reasons": [
                {**empty, "code": "teaches_skill", "skills": [sql]},
                {**empty, "code": "level_above", "skills": [sql], "levels": 3},
                {**empty, "code": "can_swap", "skills": [git]},
                {**empty, "code": "shared_language", "languages": ["en"]},
                {**empty, "code": "shared_time", "times": [evening]},
            ],
            "warnings": [],
            "local_time_difference": -270,
            "country_code": "DE",
        }
    ]
    assert ok(ana.get(f"/discover/{ben.ids['public']}")) == {
        "person": {"id": ben.ids["public"], "display_name": "Ben", "portrait": None},
        "skills": [
            {"skill": sql, "direction": "teach", "level": 3, "target_level": None,
             "study_together": False},
            {"skill": git, "direction": "learn", "level": 0, "target_level": 2,
             "study_together": False},
        ],
        "languages": [
            {"code": "de", "comfort": "fluent"}, {"code": "en", "comfort": "fluent"},
        ],
        "country_code": "DE", "city": "Berlin", "institution": "TU", "department": "cse",
        "usual_times": ["1_evening"], "contact": None,
    }  # fmt: skip


def test_a_hidden_field_looks_exactly_like_an_empty_one(
    ana: Person, ben: Person, new_person: NewPerson, db: Session
) -> None:
    """The same answers whether Ben entered nothing, or entered everything and shows nothing."""
    everything = " ".join(HIDDEN)
    facts: dict[str, Any] = {
        "country_code": "IN", "city": "Mysuru", "institution": "NIE", "department": "cse",
        "languages": {"kn": "fluent"},
    }  # fmt: skip
    about(db, ana, **facts)
    opt_in(ana, "Ana", learn("SQL"), show=everything, times="1_evening")
    opt_in(ben, "Ben", teach("SQL"), times="1_evening")
    searches: list[dict[str, Any]] = [
        {}, {"language": "kn"}, {"language": "de"}, {"relationship": "mentor"},
        *({"scope": scope} for scope in ("country", "city", "institution", "department")),
    ]  # fmt: skip

    def answers() -> list[Any]:
        paths = [ok(ana.get("/discover", params=params)) for params in searches]
        return [*paths, ok(ana.get(f"/discover/{ben.ids['public']}"))]

    before = answers()
    about(db, ben, **facts)
    zone(ben, "Pacific/Auckland")  # Published hours must not give it away either.
    assert answers() == before
    zone(ben, "Asia/Kolkata")
    assert answers() == before
    assert [len(answer["items"]) for answer in before[:-1]] == [1, 0, 0, 1, 0, 0, 0, 0]
    assert before[0]["items"][0]["warnings"][0]["code"] == "language_not_listed"

    opt_in(ben, "Ben", teach("SQL"), show=everything, times="1_evening")
    after = answers()
    assert [len(answer["items"]) for answer in after[:-1]] == [1, 1, 0, 1, 1, 1, 1, 1]
    assert after[0]["items"][0]["local_time_difference"] == 330


@pytest.mark.parametrize(
    ("field", "params"),
    [
        ("country", {"scope": "country"}),
        ("city", {"scope": "city"}),
        ("institution", {"scope": "institution"}),
        ("department", {"scope": "department"}),
        ("languages", {"language": "kn"}),
    ],
)
def test_a_filter_needs_my_own_field_first(
    ana: Person, ben: Person, db: Session, field: str, params: dict[str, str]
) -> None:
    assert code_of(ana.get("/discover", params=params)) == (409, "show_first")
    facts = {"country_code": "IN", "city": "Mysuru", "institution": "NIE", "department": "cse",
             "languages": {"kn": "fluent"}}  # fmt: skip
    about(db, ana, **facts)
    others = " ".join(HIDDEN - {field})
    opt_in(ana, "Ana", learn("SQL"), show=others)
    assert code_of(ana.get("/discover", params=params)) == (409, "show_first")
    opt_in(ana, "Ana", learn("SQL"), show=field)
    assert ana.get("/discover", params=params).status_code == 200


def test_scopes_hold_only_people_inside_them(
    ana: Person, new_person: NewPerson, db: Session
) -> None:
    """Criterion C14."""
    everything = " ".join(HIDDEN)
    about(db, ana, country_code="IN", city="Mysuru", institution="NIE", department="cse")
    opt_in(ana, "Ana", learn("SQL"), show=everything)
    people = {
        "Same": ("IN", "mysuru", "NIE", "cse"),
        "City": ("IN", "Mysuru", "Other", "ise"),
        "Country": ("IN", "Hubli", "Other", "ise"),
        "Department": ("DE", "Berlin", "TU", "cse"),
        "Namesake": ("US", "Mysuru", "TU", "ise"),
    }
    for name, (country, city, institution, department) in people.items():
        person = new_person(name)
        about(db, person, country_code=country, city=city, institution=institution,
              department=department)  # fmt: skip
        opt_in(person, name, teach("SQL"), show=everything)
    assert set(found(ana)) == set(people)
    assert set(found(ana, scope="country")) == {"Same", "City", "Country"}
    assert set(found(ana, scope="city")) == {"Same", "City"}
    assert set(found(ana, scope="institution")) == {"Same"}
    assert set(found(ana, scope="department")) == {"Same", "Department"}


def test_an_empty_scope_offers_a_wider_one(ana: Person, ben: Person, db: Session) -> None:
    about(db, ana, country_code="IN", city="Mysuru", institution="NIE")
    about(db, ben, country_code="IN")
    opt_in(ana, "Ana", learn("SQL"), show="country city institution")
    opt_in(ben, "Ben", teach("SQL"))
    assert ok(ana.get("/discover?scope=institution"))["wider"] == "worldwide"
    opt_in(ben, "Ben", teach("SQL"), show="country")
    answer = ok(ana.get("/discover?scope=institution"))
    assert (answer["items"], answer["wider"]) == ([], "country")
    nobody = ok(ana.get("/discover", params={"scope": "city", "skill_id": skill("Rust")}))
    assert (nobody["items"], nobody["wider"]) == ([], None)


def test_the_kinds_of_partner(ana: Person, ben: Person, new_person: NewPerson) -> None:
    opt_in(ana, "Ana", learn("SQL", 1, together=True), teach("Git", 2))
    opt_in(ben, "Ben", teach("SQL", 2))
    for name, skills in {
        "Same": [learn("SQL", 1, together=True)],
        "Near": [learn("SQL", 0, together=True)],
        "Far": [learn("SQL", 2, 3, together=True), learn("SQL", 2, 3)][:1],
        "Alone": [learn("SQL", 1)],
        "Swapper": [teach("SQL", 3), learn("Git", 0)],
        "Beginner": [learn("Git", 1)],
        "Expert": [learn("Git", 2, 3)],
    }.items():
        opt_in(new_person(name), name, *skills)
    assert found(ana)[:1] == ["Swapper"]
    assert set(found(ana)) == {"Ben", "Swapper", "Same", "Near", "Far"}
    assert set(found(ana, relationship="mentor")) == {"Ben", "Swapper"}
    assert found(ana, relationship="exchange") == ["Swapper"]
    together = ok(ana.get("/discover?relationship=together"))["items"]
    assert together[0]["person"]["display_name"] == "Same"
    assert {item["relationship"] for item in together} == {"together"}
    codes = [reason["code"] for reason in together[0]["reasons"]]
    assert codes == ["both_learning", "same_level", "same_target"]
    assert set(found(ana, relationship="can_help")) == {"Swapper", "Beginner"}
    # Someone who only teaches sees whom they can help, without asking for it.
    assert set(found(ben)) == {"Ana", "Same", "Near", "Alone"}
    assert found(ben, skill_id=skill("Git")) == ["Ana"]


def test_no_common_language_comes_last(ana: Person, new_person: NewPerson, db: Session) -> None:
    about(db, ana, languages={"kn": "fluent", "hi": "conversational"})
    for name, languages, show in (
        ("None", {"de": "fluent"}, "languages"),
        ("Hidden", {"de": "fluent"}, ""),
        ("Partly", {"hi": "fluent"}, "languages"),
        ("Common", {"kn": "comfortable"}, "languages"),
    ):
        person = new_person(name)
        about(db, person, languages=languages)
        # The one without a common language is otherwise the best match.
        opt_in(person, name, teach("SQL"), *([learn("Git")] if name == "None" else []), show=show)
    opt_in(ana, "Ana", learn("SQL"), teach("Git"), show="languages")
    items = ok(ana.get("/discover"))["items"]
    assert items[-1]["person"]["display_name"] == "None"
    notes = {
        item["person"]["display_name"]: [n["code"] for n in item["warnings"]] for item in items
    }
    assert notes == {
        "None": ["no_shared_language"], "Hidden": ["language_not_listed"],
        "Partly": ["partly_shared_language"], "Common": [],
    }  # fmt: skip
    assert found(ana, language="kn") == ["Common"]


def test_pages_and_a_pool_that_is_cut(
    ana: Person, new_person: NewPerson, db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    for number in range(23):
        opt_in(new_person("T"), f"T{number}", teach("SQL"))
    first, second = (ok(ana.get("/discover", params={"page": page})) for page in (1, 2))
    assert (len(first["items"]), first["more"], first["pool_limited"]) == (20, True, False)
    assert (len(second["items"]), second["more"]) == (3, False)
    ids = {item["person"]["id"] for item in first["items"] + second["items"]}
    assert len(ids) == 23
    assert ana.get("/discover?page=6").status_code == 422
    monkeypatch.setattr(pool, "MOST_FOR_A_SKILL", 10)
    # Half is kept for people nearby, although everyone else shares a language.
    about(db, ana, languages={"kn": "fluent"})
    zone(ana, "Asia/Kolkata")
    db.execute(
        text(
            "INSERT INTO learner_profiles (user_id, languages, country_code)"
            " SELECT id, CASE WHEN time_zone = 'Asia/Dhaka' THEN '[]'"
            ' ELSE \'[{"code": "kn", "comfort": "fluent"}]\' END::jsonb, \'BD\''
            " FROM (SELECT id, time_zone FROM users WHERE display_name = 'T') people"
        )
    )
    db.execute(text("UPDATE discovery_profiles SET show_languages = true, show_country = true"))
    db.execute(
        text(
            "UPDATE users SET time_zone = 'Asia/Dhaka' WHERE id IN (SELECT id FROM users"
            " WHERE display_name = 'T' ORDER BY id LIMIT 7)"
        )
    )
    db.commit()
    cut = ok(ana.get("/discover"))
    assert (len(cut["items"]), cut["pool_limited"]) == (10, True)
    assert sum(item["local_time_difference"] == 30 for item in cut["items"]) == 5


def test_guests_and_real_people_never_meet(
    ana: Person, ben: Person, new_person: NewPerson, db: Session
) -> None:
    guest, invented, elsewhere = (new_person(name) for name in ("G", "I", "E"))
    opt_in(guest, "Guest", learn("SQL"))
    opt_in(invented, "Invented", teach("SQL"))
    opt_in(elsewhere, "Elsewhere", teach("SQL"))
    as_guests(db, guest, invented)
    as_guests(db, elsewhere)
    assert found(ana) == ["Ben"]
    assert found(guest) == ["Invented"]
    for me, other in ((ana, invented), (guest, ben), (guest, elsewhere)):
        path = f"/discover/{other.ids['public']}"
        assert me.get(path).json() == me.get(f"/discover/{MISSING}").json()
        assert code_of(contact(me, other)) == (404, "not_found")
        body = {"public_id": other.ids["public"], "reason": "spam", "also_block": True}
        assert code_of(me.post("/reports", body)) == (404, "not_found")
    # A guest does not wait a day.
    make_new(db, guest, fixed_now())
    pair = connect(guest, invented)
    assert ok(guest.get(pair))["is_sample"] is True
    # History outside a space could never be deleted with the copy, so there is none.
    types = select(Event.type).where(Event.type.startswith("contact."), Event.space_id.is_(None))
    assert db.scalars(types).all() == []


def fixed_now() -> Any:
    from app import clock

    return clock.now()


def test_the_shared_sample_account_cannot_join(new_person: NewPerson, db: Session) -> None:
    person = new_person()
    db.execute(text("UPDATE users SET is_sample = true"))
    db.commit()
    response = person.put("/me/discovery", profile("A", teach()))
    assert code_of(response) == (403, "sample_account")


# --- Contacts ---------------------------------------------------------------------------


def test_agreeing_makes_one_pair(ana: Person, ben: Person, db: Session) -> None:
    made = ok(contact(ana, ben))
    assert made == {
        "id": made["id"], "i_sent": True,
        "person": {"id": ben.ids["public"], "display_name": "Ben", "portrait": None},
        "skill": {"id": skill("SQL"), "name": "SQL"}, "kind": "learn_from", "status": "pending",
        "expires_at": "2027-01-18T09:00:00Z", "space_id": None,
    }  # fmt: skip
    assert ok(ana.get(f"/discover/{ben.ids['public']}"))["contact"] == made
    received = ok(ben.get("/contacts"))["items"]
    assert [(c["i_sent"], c["person"]["display_name"]) for c in received] == [(False, "Ana")]
    assert "secretname" not in ben.get("/contacts").text

    accepted = ok(ben.post(f"/contacts/{made['id']}/accept"))
    assert accepted["person"]["display_name"] == "Anasecretname"
    assert ok(ana.get("/contacts"))["items"][0]["person"]["display_name"] == "Bensecretname"
    assert code_of(ben.post(f"/contacts/{made['id']}/accept")) == (409, "already_accepted")
    space = f"/spaces/{accepted['space_id']}"
    assert ok(ana.get(space))["name"] == "Anasecretname and Bensecretname"
    assert (ok(ana.get(space))["kind"], ok(ana.get(space))["my_role"]) == ("pair", "member")
    assert ok(ana.get("/spaces"))["items"] == []
    pairs = ok(ana.get("/pairs"))["items"]
    assert [(p["space_id"], p["partner"]["display_name"], p["ended"]) for p in pairs] == [
        (accepted["space_id"], "Bensecretname", False)
    ]
    assert code_of(contact(ana, ben)) == (409, "already_connected")
    assert db.scalar(select(func.count()).select_from(Space)) == 1


def test_only_what_was_published_is_copied(world: World, ben: Person, db: Session) -> None:
    mina, space = world.member, world.space
    wants(mina, space, "Rust")
    goal = {"text": "Private goal", "skill_id": skill("Rust")}
    assert mina.post(f"{space}/me/goals", goal).status_code == 201
    opt_in(mina, "M", learn("SQL", together=True))
    pair = connect(mina, ben)
    mine = ok(mina.get(f"{pair}/me/skills"))["items"]
    assert [(s["skill"]["name"], s["study_together"]) for s in mine] == [("SQL", True)]
    assert ok(mina.get(f"{pair}/me/goals"))["items"] == []
    assert ok(mina.get(f"{pair}/me/availability"))["slots"] == []
    assert ok(ben.get(f"{pair}/me/skills"))["items"][0]["direction"] == "teach"
    # And the pair can be used at once.
    assert book(mina, ben, pair)["status"] == "confirmed"


@pytest.mark.parametrize(
    ("kind", "mine", "theirs", "good"),
    [
        ("learn_from", learn(), teach(), True),
        ("learn_from", learn(), learn(), False),
        ("teach", teach(), learn(), True),
        ("teach", learn(), learn(), False),
        ("together", learn(together=True), learn(together=True), True),
        ("together", learn(together=True), learn(), False),
        ("together", learn(), learn(together=True), False),
    ],
)
def test_a_contact_must_fit_what_was_published(
    new_person: NewPerson, kind: str, mine: Any, theirs: Any, good: bool
) -> None:
    a, b = new_person(), new_person()
    opt_in(a, "A", mine)
    opt_in(b, "B", theirs)
    response = contact(a, b, kind)
    if good:
        assert response.status_code == 201
        opt_in(b, "B", teach("Rust"))  # It no longer fits when it is answered.
        answer = b.post(f"/contacts/{response.json()['id']}/accept")
        assert code_of(answer) == (409, "not_offered")
    else:
        assert code_of(response) == (409, "not_offered")


def test_there_is_no_free_text(ana: Person, ben: Person) -> None:
    body = {"to": ben.ids["public"], "skill_id": skill("SQL"), "kind": "learn_from"}
    response = ana.post("/contacts", {**body, "message": "Write to me at x"})
    assert code_of(response) == (422, "invalid_input")


def test_who_can_answer_a_contact(ana: Person, ben: Person, new_person: NewPerson) -> None:
    id_ = ok(contact(ana, ben))["id"]
    stranger = new_person()
    for action in ("accept", "decline", "withdraw"):
        assert code_of(stranger.post(f"/contacts/{id_}/{action}")) == (404, "not_found")
    assert code_of(ana.post(f"/contacts/{id_}/accept")) == (403, "not_allowed")
    assert code_of(ben.post(f"/contacts/{id_}/withdraw")) == (403, "not_allowed")
    assert code_of(contact(ana, ben)) == (409, "already_asked")
    opt_in(ana, "Ana", learn("SQL"), teach("Git"))
    opt_in(ben, "Ben", teach("SQL"), learn("Git"))
    assert code_of(contact(ben, ana, "teach")) == (409, "they_asked_first")
    assert ok(ana.post(f"/contacts/{id_}/withdraw"))["status"] == "withdrawn"
    assert code_of(ben.post(f"/contacts/{id_}/decline")) == (409, "already_withdrawn")


def test_expiry_and_asking_again(ana: Person, ben: Person, clock: Clock) -> None:
    id_ = ok(contact(ana, ben))["id"]
    clock.time += timedelta(days=7)
    assert ok(ana.get("/contacts"))["items"][0]["status"] == "expired"
    assert ok(ana.get(f"/discover/{ben.ids['public']}"))["contact"] is None
    assert code_of(ben.post(f"/contacts/{id_}/accept")) == (409, "expired")
    assert code_of(contact(ana, ben)) == (409, "asked_before")
    # Ben may ask Ana, because Ben has not asked before.
    assert contact(ben, ana, "teach").status_code == 201
    clock.time += timedelta(days=83)
    assert contact(ana, ben).status_code == 201


def test_someone_who_came_back_is_not_recognised(ana: Person, ben: Person) -> None:
    id_ = ok(contact(ana, ben))["id"]
    ok(ben.post(f"/contacts/{id_}/decline"))
    assert ok(ana.get("/contacts"))["items"][0]["person"]["display_name"] == "Ben"
    ben.delete("/me/discovery")
    fixed_clock_forward()
    opt_in(ben, "Someone else", teach("SQL"))
    assert code_of(contact(ana, ben)) == (409, "not_taking_contacts")
    listed = ok(ana.get("/contacts"))["items"][0]["person"]
    assert listed == {"id": id_, "display_name": "No longer in discovery", "portrait": None}


def fixed_clock_forward() -> None:
    from app import clock

    clock.now.time += timedelta(minutes=1)  # type: ignore[attr-defined]


def test_how_many_people_someone_can_ask(
    ana: Person, new_person: NewPerson, clock: Clock, db: Session
) -> None:
    people = [new_person("T") for _ in range(7)]
    for person in people:
        opt_in(person, "T", teach("SQL"))
    sent = [ok(contact(ana, person))["id"] for person in people[:5]]
    assert code_of(contact(ana, people[5])) == (429, "too_many_attempts")
    clock.time += timedelta(days=1)
    assert code_of(contact(ana, people[5])) == (409, "too_many_contacts")
    ok(ana.post(f"/contacts/{sent[0]}/withdraw"))
    assert contact(ana, people[5]).status_code == 201
    # Twenty in thirty days, whatever happened to them
    ok(people[1].post(f"/contacts/{sent[1]}/decline"))
    clock.time += timedelta(days=1)
    row = db.get_one(Contact, uuid.UUID(sent[0]))
    for number in range(14):
        db.execute(
            text(
                "INSERT INTO contacts (id, sender_id, recipient_id, skill_id, kind, status,"
                " expires_at, created_at) SELECT gen_random_uuid(), sender_id, recipient_id,"
                " skill_id, kind, 'declined', expires_at, created_at + :n * interval '1 minute'"
                " FROM contacts WHERE id = :id"
            ),
            {"id": row.id, "n": number},
        )
    db.commit()
    assert code_of(contact(ana, people[6])) == (429, "too_many_attempts")


def test_a_full_inbox_is_refused_without_a_reason(
    ana: Person, ben: Person, new_person: NewPerson
) -> None:
    for _ in range(20):
        person = new_person("L")
        opt_in(person, "L", learn("SQL"))
        assert contact(person, ben).status_code == 201
    assert code_of(contact(ana, ben)) == (409, "not_taking_contacts")


def test_new_accounts_wait_a_day(ana: Person, ben: Person, db: Session, clock: Clock) -> None:
    make_new(db, ana, clock.time)
    assert code_of(contact(ana, ben)) == (403, "account_too_new")
    clock.time += timedelta(hours=1)
    assert contact(ana, ben).status_code == 201


def test_at_most_twenty_pairs(
    ana: Person, ben: Person, new_person: NewPerson, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr("app.network.contacts.MAX_PAIRS", 1)
    cy = new_person("Cy")
    opt_in(cy, "Cy", learn("SQL"))
    first, second = (ok(contact(person, ben))["id"] for person in (ana, cy))
    pair = f"/spaces/{ok(ben.post(f'/contacts/{first}/accept'))['space_id']}"
    assert code_of(ben.post(f"/contacts/{second}/accept")) == (409, "too_many_pairs")
    dee = new_person("Dee")
    opt_in(dee, "Dee", teach("SQL"))
    assert code_of(contact(ana, dee)) == (409, "too_many_pairs")
    mine = ok(ben.get(pair))["my_membership_id"]
    assert ben.delete(f"{pair}/members/{mine}").status_code == 204
    assert ben.post(f"/contacts/{second}/accept").status_code == 200


@pytest.mark.parametrize(
    ("limit", "call", "code"),
    [
        ("discovery_search", lambda p: p.get("/discover"), 200),
        ("discovery_view", lambda p: p.get(f"/discover/{MISSING}"), 404),
        ("report", lambda p: p.post("/reports", {"public_id": MISSING, "reason": "spam"}), 404),
    ],
)
def test_limits(
    ana: Person, ben: Person, visitor: Callable[[], Person], monkeypatch: pytest.MonkeyPatch,
    limit: str, call: Callable[[Person], Any], code: int,
) -> None:  # fmt: skip
    assert LIMITS[limit][0] == {"discovery_search": 60, "discovery_view": 200, "report": 10}[limit]
    monkeypatch.setitem(LIMITS, limit, (3, LIMITS[limit][1]))
    assert [call(ana).status_code for _ in range(4)] == [code] * 3 + [429]
    assert call(ben).status_code == code  # Everyone has their own.
    # A new sign-in is not a new allowance.
    again = visitor()
    body = {"email": ana.email, "password": PASSWORD}
    again.csrf = ok(again.post("/auth/sign-in", body))["csrf_token"]
    assert code_of(call(again)) == (429, "too_many_attempts")


# --- Pairs ------------------------------------------------------------------------------


@pytest.fixture
def pair(ana: Person, ben: Person) -> str:
    return connect(ana, ben)


def test_a_pair_is_closed_to_everyone_else(
    pair: str, ana: Person, ben: Person, new_person: NewPerson
) -> None:
    """Criterion C19."""
    cy = new_person("Cy")
    opt_in(cy, "Cy", learn("SQL"))
    for path in ("", "/members", f"/members/{ana.ids[pair]}", "/sessions", "/suggestions"):
        assert code_of(cy.get(pair + path)) == (404, "not_found")
        assert ana.get(pair + path).status_code == 200
    member = f"{pair}/members/{ben.ids[pair]}"
    refused = [
        ana.post(f"{pair}/invites", {}),
        ana.get(f"{pair}/invites"),
        ana.patch(pair, {"name": "Mine"}),
        ana.patch(member, {"role": "organiser"}),
        ana.delete(member),
        ana.get(f"{pair}/organiser/gaps"),
        ana.get(f"{pair}/organiser/unanswered"),
        ana.post(f"{pair}/skills", {"name": "Welding", "area": "Making"}),
    ]
    assert {code_of(response) for response in refused} == {(403, "not_allowed")}


def test_ending_a_pair(pair: str, ana: Person, ben: Person, clock: Clock, db: Session) -> None:
    past = book(ana, ben, pair)
    clock.time = AT + 2 * HOUR
    for person in (ana, ben):
        ok(person.post(f"{pair}/sessions/{past['id']}/reflections", {"happened": True}))
    coming = book(ana, ben, pair, AT + 24 * HOUR)
    assert ana.delete(f"{pair}/members/{ana.ids[pair]}").status_code == 204
    assert ok(ana.get("/pairs"))["items"] == []
    assert code_of(ana.get(pair)) == (404, "not_found")
    assert [p["ended"] for p in ok(ben.get("/pairs"))["items"]] == [True]
    assert ok(ben.get(f"{pair}/sessions/{past['id']}"))["status"] == "completed"
    assert ok(ben.get(f"{pair}/sessions/{coming['id']}"))["status"] == "cancelled"
    assert code_of(ask(ben, ana, pair, AT + 48 * HOUR)) == (404, "not_found")
    # The last one can leave too. The space then keeps no names.
    assert ben.delete(f"{pair}/members/{ben.ids[pair]}").status_code == 204
    assert ok(ben.get("/pairs"))["items"] == []
    db.rollback()
    assert db.scalars(select(Space.name)).all() == ["Closed space"]


def test_a_new_agreement_makes_a_new_pair(
    pair: str, ana: Person, ben: Person, clock: Clock
) -> None:
    ana.delete(f"{pair}/members/{ana.ids[pair]}")
    assert code_of(contact(ana, ben)) == (409, "asked_before")
    clock.time += timedelta(days=90)
    assert connect(ana, ben) != pair
    assert [p["ended"] for p in ok(ben.get("/pairs"))["items"]] in ([False, True], [True, False])


def test_a_pair_follows_a_new_name(pair: str, ana: Person, ben: Person) -> None:
    ok(ana.patch("/me", {"display_name": "Zoe"}))
    assert ok(ben.get(pair))["name"] == "Bensecretname and Zoe"


def test_switching_off_keeps_pairs_and_closes_contacts(
    pair: str, ana: Person, ben: Person, new_person: NewPerson
) -> None:
    cy, dee = new_person("Cy"), new_person("Dee")
    opt_in(cy, "Cy", learn("Git"))
    opt_in(dee, "Dee", teach("Rust"))
    opt_in(ben, "Ben", teach("Git"), learn("Rust"))
    ok(contact(cy, ben, name="Git"))
    ok(contact(ben, dee, name="Rust"))
    ben.delete("/me/discovery")
    for person in (cy, dee, ben):
        items = ok(person.get("/contacts"))["items"]
        latest = [c for c in items if c["status"] != "accepted"]
        assert [(c["status"], c["person"]["display_name"]) for c in latest] == [
            ("closed", "No longer in discovery")
        ] * len(latest)
        assert latest
    answer = dee.post(f"/contacts/{ok(dee.get('/contacts'))['items'][0]['id']}/accept")
    assert code_of(answer) == (409, "already_closed")
    assert ok(ana.get("/pairs"))["items"][0]["ended"] is False


# --- Blocking ---------------------------------------------------------------------------


def test_blocking_from_discovery_works_both_ways(ana: Person, ben: Person) -> None:
    id_ = ok(contact(ana, ben))["id"]
    assert ben.post("/blocks", {"public_id": ana.ids["public"]}).status_code == 204
    assert ben.post("/blocks", {"public_id": ana.ids["public"]}).status_code == 404
    opt_in(ben, "Ben", teach("SQL"), learn("Git"))
    opt_in(ana, "Ana", learn("SQL"), teach("Git"))
    for me, other in ((ana, ben), (ben, ana)):
        assert found(me) == []
        unknown = me.get(f"/discover/{MISSING}")
        assert me.get(f"/discover/{other.ids['public']}").json() == unknown.json()
        assert code_of(contact(me, other)) == (404, "not_found")
        listed = ok(me.get("/contacts"))["items"][0]
        assert (listed["status"], listed["person"]["id"]) == ("closed", id_)
    assert code_of(ben.post(f"/contacts/{id_}/accept")) == (409, "already_closed")
    assert ok(ana.get("/blocks"))["items"] == []  # The blocked person is not told.
    blocks = ok(ben.get("/blocks"))["items"]
    assert [b["name"] for b in blocks] == ["Ana"]
    assert code_of(ana.delete(f"/blocks/{blocks[0]['id']}")) == (404, "not_found")
    assert ben.delete(f"/blocks/{blocks[0]['id']}").status_code == 204
    assert found(ana) == ["Ben"]
    assert ok(ana.get("/contacts"))["items"][0]["status"] == "closed"  # Not restored


@pytest.mark.parametrize("how", ["leave", "block"])
def test_blocking_a_partner_looks_like_leaving(
    pair: str, ana: Person, ben: Person, how: str, db: Session
) -> None:
    """The other person gets the same answers in both cases, except in discovery."""
    session = book(ana, ben, pair)
    if how == "leave":
        assert ben.delete(f"{pair}/members/{ben.ids[pair]}").status_code == 204
    else:
        body = {"space_id": pair.split("/")[-1], "membership_id": ana.ids[pair]}
        assert ben.post("/blocks", body).status_code == 204
        assert ben.post("/blocks", body).status_code == 404  # They are no longer in it.
    assert ok(ben.get("/pairs"))["items"] == []
    pairs = ok(ana.get("/pairs"))["items"]
    assert [(p["ended"], p["partner"]["display_name"]) for p in pairs] == [(True, "Bensecretname")]
    assert ok(ana.get(pair))["name"] == "Anasecretname and Bensecretname"
    assert ok(ana.get(f"{pair}/sessions/{session['id']}"))["status"] == "cancelled"
    assert ok(ana.get("/contacts"))["items"][0]["status"] == "accepted"
    assert code_of(ask(ana, ben, pair, AT + 24 * HOUR)) == (404, "not_found")
    active = select(func.count()).select_from(LearningSession)
    assert db.scalar(active.where(LearningSession.status == "confirmed")) == 0


def test_blocking_in_a_community_only_hides(world: World, db: Session) -> None:
    olu, mina = world.organiser, world.member
    body = {"space_id": world.space.split("/")[-1], "membership_id": olu.ids[world.space]}
    assert mina.post("/blocks", body).status_code == 204
    assert mina.post("/blocks", body).status_code == 204
    assert db.scalar(select(func.count()).select_from(Block)) == 1
    assert len(ok(olu.get(f"{world.space}/members"))["items"]) == 2
    # The name that Mina saw, so that the right person can be unblocked
    assert [b["name"] for b in ok(mina.get("/blocks"))["items"]] == ["Olu"]


@pytest.mark.parametrize("path", ["/blocks", "/reports"])
def test_only_people_one_can_see(world: World, path: str) -> None:
    space, me = world.space.split("/")[-1], world.member
    more = {"reason": "spam", "also_block": False} if path == "/reports" else {}

    def send(person: Person, **who: Any) -> tuple[int, str]:
        return code_of(person.post(path, {**who, **more}))

    there = {"space_id": space, "membership_id": me.ids[world.space]}
    assert send(world.stranger, **there) == (404, "not_found")
    assert send(me, **there) == (422, "not_yourself")
    other = {"space_id": space, "membership_id": world.stranger.ids["membership"]}
    assert send(me, **other) == (404, "not_found")
    for bad in ({}, {"space_id": space}, {**there, "public_id": MISSING}):
        assert send(me, **bad) == (422, "invalid_input")


# --- Reports ----------------------------------------------------------------------------


def test_a_report_keeps_what_the_reporter_could_see(
    pair: str, ana: Person, ben: Person, db: Session, clock: Clock
) -> None:
    session = book(ana, ben, pair)
    path = f"{pair}/sessions/{session['id']}"
    link = "https://bad.example/x"
    ok(ben.patch(path, {"version": session["version"], "agenda": "Rude", "meeting_link": link}))
    ok(ben.post(f"{pair}/me/skills", learn("Git")))
    ok(ana.post(f"{pair}/me/skills", teach("Git")))
    ok(ask(ben, ana, pair, AT + 24 * HOUR, name="Git", message="A rude message"))
    ok(ask(ana, ben, pair, AT + 48 * HOUR, message="My own words"))
    body = {
        "space_id": pair.split("/")[-1], "membership_id": ben.ids[pair],
        "reason": "harassment", "detail": "Please look", "also_block": True,
    }  # fmt: skip
    assert ana.post("/reports", body).status_code == 204
    row = db.scalars(select(Report)).one()
    assert (row.reason, row.detail, row.reported_id) == (
        "harassment", "Please look", user_id(db, ben),
    )  # fmt: skip
    assert row.evidence["name"] == "Bensecretname"
    assert {r["message"] for r in row.evidence["requests"]} == {None, "A rude message"}
    assert [(s["agenda"], s["meeting_link"]) for s in row.evidence["sessions"]] == [("Rude", link)]
    assert row.evidence["contacts"][0]["skill"] == "SQL"
    assert ok(ana.get("/pairs"))["items"] == []  # Blocked afterwards


def test_someone_i_blocked_can_still_be_reported(ana: Person, ben: Person, db: Session) -> None:
    ana.post("/blocks", {"public_id": ben.ids["public"]})
    body = {"public_id": ben.ids["public"], "reason": "pretending", "also_block": False}
    assert ana.post("/reports", body).status_code == 204
    body["public_id"] = ana.ids["public"]
    assert code_of(ben.post("/reports", body)) == (404, "not_found")
    assert db.scalars(select(Report)).one().evidence["name"] == "Ben"


def test_handling_reports_from_the_command_line(
    ana: Person, ben: Person, db: Session, clock: Clock, visitor: Callable[[], Person],
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str],
) -> None:  # fmt: skip
    monkeypatch.setattr(cli, "get_settings", make_settings)

    def run(*args: str) -> tuple[int, str]:
        code = cli.main(list(args))
        printed = capsys.readouterr()
        return code, printed.out + printed.err

    body = {"public_id": ben.ids["public"], "reason": "spam", "detail": "Look", "also_block": False}
    ana.post("/reports", body)
    id_ = str(db.scalars(select(Report.id)).one())
    printed = run("reports", "list")[1]
    for part in (id_, "spam", "Look", ana.email, ben.email, '"name": "Ben"'):
        assert part in printed
    assert run("reports", "resolve", MISSING) == (1, "Not found\n")
    assert run("reports", "resolve", id_)[0] == 0
    assert run("reports", "list") == (0, "No reports are waiting.\n")
    db.rollback()
    assert db.scalar(select(func.count()).select_from(Report)) == 1
    clock.time += timedelta(days=90)
    run("reports", "list")
    db.rollback()
    assert db.scalar(select(func.count()).select_from(Report)) == 0

    waiting = ok(contact(ana, ben))["id"]
    assert run("suspend", "nobody@example.com") == (1, "Not found\n")
    assert run("suspend", ben.email)[0] == 0
    assert ben.get("/me").status_code == 401
    assert found(ana) == []
    assert code_of(ana.get(f"/discover/{ben.ids['public']}")) == (404, "not_found")
    assert ok(ana.get("/contacts"))["items"][0]["status"] == "closed"
    right = visitor().post("/auth/sign-in", {"email": ben.email, "password": PASSWORD})
    wrong = visitor().post("/auth/sign-in", {"email": ben.email, "password": "a wrong guess"})
    assert (right.status_code, right.json()) == (401, wrong.json())
    assert run("unsuspend", ben.email)[0] == 0
    signed_in = visitor().post("/auth/sign-in", {"email": ben.email, "password": PASSWORD})
    assert signed_in.status_code == 200
    assert waiting


# --- Deleting an account ----------------------------------------------------------------


def test_deleting_an_account_leaves_nothing_in_discovery(
    ana: Person, ben: Person, new_person: NewPerson, db: Session, clock: Clock
) -> None:
    """Criterion C32, with everything that this module can store."""
    about(db, ana, city="Secretcity", languages={"kn": "fluent"})
    opt_in(ana, "Publicsecret", learn("SQL"), show="city languages", times="1_evening")
    pair = connect(ana, ben)
    old_pair_with = new_person("Cy")
    opt_in(old_pair_with, "Cy", teach("SQL"))
    old = connect(ana, old_pair_with)
    ana.delete(f"{old}/members/{ana.ids[old]}")  # Its name still holds Ana's name.
    book(ana, ben, pair)
    ok(ask(ana, ben, pair, AT + 24 * HOUR, message="A secret message"))
    eve = new_person("Eve")
    opt_in(eve, "Eve", learn("Git"))
    waiting = new_person("Wil")
    opt_in(waiting, "Wil", teach("SQL"))
    ok(contact(ana, waiting))
    ana.post("/blocks", {"public_id": eve.ids["public"]})
    body = {"public_id": ben.ids["public"], "reason": "spam", "also_block": False}
    assert ana.post("/reports", body).status_code == 204
    preview = ok(ana.get("/me/deletion-preview"))
    assert [s["name"] for s in preview["spaces_left"]] == ["Anasecretname and Bensecretname"]
    assert (preview["sessions_cancelled"], preview["requests_closed"]) == (1, 1)
    id_ = user_id(db, ana)
    db.rollback()

    assert ana.post("/me/delete", DELETE).status_code == 204
    everything = "".join(
        str(row) for table in Base.metadata.sorted_tables for row in db.execute(select(table))
    )
    for secret in ("Anasecretname", "Publicsecret", "Secretcity", "secret message", ana.email,
                   ana.ids["public"]):  # fmt: skip
        assert secret not in everything, secret
    columns: list[Any] = [
        Contact.sender_id, Contact.recipient_id, Block.blocker_id, Block.blocked_id,
        DiscoveryProfile.user_id, DiscoverySkill.user_id, Report.reporter_id,
    ]  # fmt: skip
    for column in columns:
        query = select(func.count()).select_from(column.class_).where(column == id_)
        assert db.scalar(query) == 0, column
    pairs = ok(ben.get("/pairs"))["items"]
    assert [(p["ended"], p["partner"]["display_name"]) for p in pairs] == [(True, "Former member")]
    assert ok(ben.get(pair))["name"] == "Bensecretname and Former member"
    assert ok(waiting.get("/contacts"))["items"] == []
    assert found(waiting) == []
    assert db.scalar(select(func.count()).select_from(User)) == 5
    assert db.scalar(select(func.count()).select_from(MemberSkill)) == 2  # Ben's and Cy's


# --- Notifications ----------------------------------------------------------------------


def notices(person: Person) -> list[tuple[str, str | None]]:
    items = ok(person.get("/me/notifications"))["items"]
    return [
        (item["kind"], item["person"] and item["person"]["display_name"])
        for item in items
        if item["kind"].startswith("contact")
    ]


@pytest.mark.parametrize("guests", [False, True])
def test_contacts_are_announced(ana: Person, ben: Person, db: Session, guests: bool) -> None:
    if guests:
        as_guests(db, ana, ben)
    id_ = ok(contact(ana, ben))["id"]
    assert (notices(ana), notices(ben)) == ([], [("contact_received", "Ana")])
    ok(ben.post(f"/contacts/{id_}/accept"))
    assert notices(ana) == [("contact_accepted", "Ben")]
    outside = select(Event.type, Event.actor_id, Event.subject_id).where(
        Event.type.startswith("contact."), Event.space_id.is_(None)
    )
    sent = ("contact.sent", user_id(db, ana), uuid.UUID(id_))
    assert [tuple(row) for row in db.execute(outside)] == ([] if guests else [sent])


def test_notices_after_the_other_person_deleted_the_account(ana: Person, ben: Person) -> None:
    ok(contact(ana, ben))
    assert ana.post("/me/delete", DELETE).status_code == 204
    assert notices(ben) == []


def test_an_old_notice_does_not_name_someone_who_came_back(
    ana: Person, ben: Person, new_person: NewPerson
) -> None:
    ok(contact(ana, ben))
    ana.delete("/me/discovery")
    fixed_clock_forward()
    opt_in(ana, "New identity", learn("SQL"))
    assert notices(ben) == [("contact_received", None)]
