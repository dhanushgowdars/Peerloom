"""Criteria C25 and C26: guests are apart from everyone, and nothing of them is left behind."""

import os
import re
import time
import uuid
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, date, datetime, timedelta
from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import func, select, text, update
from sqlalchemy.orm import Session

from app import cli, ratelimit, security
from app.about import schemas as rules
from app.accounts import service as accounts
from app.accounts.models import Role
from app.guests import service
from app.main import create_app
from app.models import (
    DiscoveryProfile,
    Event,
    Institution,
    Invite,
    LearnerProfile,
    LearningLog,
    LearningSession,
    Membership,
    Notification,
    Resource,
    ResourceMark,
    Sandbox,
    Space,
    User,
    XpEvent,
)
from seeds import sample
from seeds.resources import load_resources
from tests.booking import free, offers, wants
from tests.conftest import (
    API,
    PASSWORD,
    Clock,
    NewPerson,
    Person,
    World,
    code_of,
    invite,
    make_settings,
    skill,
)
from tests.guests import (
    CODES,
    count_rows,
    enter,
    no_limits,
    profile,
    remember,
)
from tests.test_sample import FINGERPRINT, snapshot

Visitor = Callable[[], Person]
HOUR = timedelta(hours=1)


@pytest.fixture(autouse=True)
def prepared(clock: Clock) -> None:
    pass


# --- Entering ---------------------------------------------------------------------------


def test_the_scenarios_are_listed(visitor: Visitor) -> None:
    shown = visitor().get("/demo/scenarios").json()
    assert shown["available"] is True
    assert [item["code"] for item in shown["items"]] == list(CODES)


@pytest.mark.parametrize("code", CODES)
def test_a_guest_finds_a_club_that_is_alive(visitor: Visitor, db: Session, code: str) -> None:
    """Without the shared sample, and with everything that the pages show."""
    guest = enter(visitor, code)
    space = guest.ids["space"]
    here = guest.get(space).json()
    assert (here["is_sample"], here["my_role"]) == (True, "member")
    assert here["name"] == sample.SPACE_NAME
    assert here["time_zone"] == "Asia/Kolkata"
    assert guest.get(f"{space}/waiting").json() == {
        "to_answer": 1, "to_confirm": 1, "to_decide": 0, "cancelled_on_you": 0,
    }  # fmt: skip
    assert len(guest.get(f"{space}/members?limit=100").json()["items"]) == 65
    me = uuid.UUID(guest.ids["user"])
    assert db.scalar(select(func.sum(XpEvent.points)).where(XpEvent.user_id == me)) >= 130
    assert db.scalar(select(func.count()).select_from(LearningLog)) == 14
    assert db.scalar(select(func.count()).where(Notification.user_id == me)) in {2, 3}
    # A notice names the person whose event has the same moment.
    for notice in db.scalars(select(Notification)):
        query = select(Event.actor_id).where(
            Event.subject_id == notice.subject_id, Event.created_at == notice.created_at
        )
        assert set(db.scalars(query)) - {me}
    assert db.scalar(select(func.count()).select_from(DiscoveryProfile)) == 11
    for model in (User, Space):
        assert set(db.scalars(select(model.is_sample))) == {True}
        assert None not in set(db.scalars(select(model.sandbox_id)))
    emails = list(db.scalars(select(User.email)))
    assert all(re.fullmatch(r"[0-9a-f-]{36}@guest\.invalid", email) for email in emails)
    assert None not in set(db.scalars(select(Event.space_id)))


@pytest.mark.parametrize("code", CODES)
@pytest.mark.parametrize("now", ["2027-01-11T00:01:00+05:30", "2027-01-17T23:58:00+05:30"])
def test_progress_board_and_notices(
    visitor: Visitor, app: FastAPI, clock: Clock, code: str, now: str
) -> None:
    """Just after a week starts, and just before it ends."""
    with app.state.session_factory.begin() as session:
        load_resources(session)
    clock.time = datetime.fromisoformat(now)
    guest = enter(visitor, code)
    space = guest.ids["space"]

    mine = guest.get("/me/progress").json()
    assert (mine["streak"]["current"], mine["streak"]["longest"]) == (5, 9)
    assert {a["code"] for a in mine["achievements"] if a["earned_on"]} >= {
        "first_session", "streak_7",
    }  # fmt: skip
    assert all(day["day"] <= mine["today"] for day in mine["days"])

    board = guest.get(f"{space}/leaderboard").json()
    assert (board["joined"], board["shown"], board["top"]) == (False, False, [])
    board = guest.put(f"{space}/leaderboard/me", {"joined": True}).json()
    assert board["shown"]
    assert len(board["top"]) >= 5

    notices = guest.get("/me/notifications").json()["items"]
    kinds = [notice["kind"] for notice in notices]
    assert {"please_confirm", "request_received", "session_completed"} <= set(kinds)
    assert all(notice["person"] and notice["skill"] for notice in notices)

    saved = guest.get("/resources?saved=true").json()["items"]
    taught = guest.get(f"/resources?skill_id={skill('Python')}").json()["items"]
    assert len(saved) == 3 if code == "beginner" else len(saved) <= 3
    assert taught

    # What was there already is never counted again.
    [session] = [
        s for s in guest.get(f"{space}/sessions?when=past").json()["items"]
        if s["status"] == "confirmed"
    ]  # fmt: skip
    done = guest.post(f"{space}/sessions/{session['id']}/reflections", {"happened": True})
    assert done.json()["status"] == "completed"
    after = guest.get("/me/progress").json()
    assert after["xp"] - mine["xp"] in {20, 30}
    yesterday = date.fromisoformat(mine["today"]) - timedelta(days=1)
    assert guest.put(f"/me/learning-log/{yesterday}", {"minutes": 15}).status_code == 200
    assert guest.get("/me/progress").json()["xp"] == after["xp"]


def test_the_club_moves_to_the_visitor(visitor: Visitor, db: Session) -> None:
    person = visitor()
    entered = person.post("/auth/guest", profile(person, "beginner", zone="America/New_York"))
    remember(person, entered.json())
    assert person.get(person.ids["space"]).json()["time_zone"] == "America/New_York"
    zones = set(db.scalars(select(User.time_zone)))
    assert {"America/New_York", "Europe/Berlin", "Asia/Tokyo"} <= zones
    assert "Asia/Kolkata" not in zones


def test_what_a_guest_changed_is_kept(visitor: Visitor) -> None:
    learned = {"id": skill("Rust"), "name": "Something else"}
    guest = enter(
        visitor,
        name="Ada",
        portrait=None,
        skills=[{"skill": learned, "direction": "learn", "level": 1, "target_level": 2}],
        goals=[{"text": "Write a parser", "skill": learned}],
        week=[{"weekday": 0, "start": "08:00", "end": "09:30"}],
    )
    space = guest.ids["space"]
    assert guest.get("/me").json()["user"]["display_name"] == "Ada"
    assert guest.get("/me").json()["user"]["portrait"] is None
    [row] = guest.get(f"{space}/me/skills").json()["items"]
    assert (row["skill"]["name"], row["level"], row["target_level"]) == ("Rust", 1, 2)
    assert guest.get(f"{space}/me/goals").json()["items"][0]["text"] == "Write a parser"
    assert len(guest.get(f"{space}/me/availability").json()["slots"]) == 1


def test_a_guest_can_know_nothing_at_all(visitor: Visitor, db: Session) -> None:
    guest = enter(visitor, skills=[], goals=[], week=[])
    assert guest.get(f"{guest.ids['space']}/waiting").json()["to_answer"] == 1
    me = uuid.UUID(guest.ids["user"])
    assert db.get(DiscoveryProfile, me) is None  # Discovery needs at least one skill.


PYTHON = {"id": skill("Python"), "name": "Python"}
LEARN = {"skill": PYTHON, "direction": "learn", "level": 0, "target_level": 1}
SLOT = {"weekday": 0, "start": "08:00", "end": "10:00"}


@pytest.mark.parametrize(
    ("change", "expected"),
    [
        ({"name": " "}, (422, "invalid_input")),
        ({"portrait": "https://example.com/me.png"}, (422, "invalid_input")),
        ({"time_zone": "Mars"}, (422, "invalid_input")),
        ({"extra": 1}, (422, "invalid_input")),
        ({"skills": [LEARN] * 21}, (422, "invalid_input")),
        ({"skills": [LEARN, LEARN]}, (409, "skill_exists")),
        ({"skills": [{**LEARN, "target_level": 0}]}, (422, "invalid_level")),
        ({"skills": [{**LEARN, "direction": "teach"}]}, (422, "invalid_level")),
        (
            {"skills": [{**LEARN, "skill": {"id": str(uuid.uuid4()), "name": "X"}}]},
            (422, "unknown_skill"),
        ),
        ({"week": [SLOT, {**SLOT, "end": "09:00"}]}, (422, "overlapping_times")),
        ({"week": [{**SLOT, "end": "07:00"}]}, (422, "invalid_input")),
    ],
)
def test_a_profile_follows_the_usual_rules(
    visitor: Visitor, db: Session, change: dict[str, Any], expected: tuple[int, str]
) -> None:
    before = count_rows(db)
    person = visitor()
    response = person.post("/auth/guest", {**profile(person), **change})
    assert code_of(response) == expected
    assert count_rows(db) == before


def test_an_institution_is_only_ever_looked_up(visitor: Visitor, db: Session) -> None:
    before = count_rows(db)["institutions"]
    db.rollback()
    with db.begin():
        db.add(Institution(name="River College", country_code="IN"))
    about = profile(visitor())["about"]
    for name in ("river college", "My Own University"):
        enter(visitor, about={**about, "institution_name": name})
    query = text("SELECT count(*) FROM learner_profiles WHERE institution_id IS NOT NULL")
    assert db.scalar(query) == 1
    assert db.scalar(select(func.count()).select_from(Institution)) == before + 1


def test_what_everyone_says_about_themselves_is_on_the_lists(visitor: Visitor, db: Session) -> None:
    for code in CODES:
        enter(visitor, code)
    names = [c.key for c in LearnerProfile.__table__.columns]
    rows = list(db.scalars(select(LearnerProfile)))
    assert len(rows) > 300
    for row in rows:
        fields = {name: getattr(row, name) for name in names}
        kept = {k: v for k, v in fields.items() if k in rules.LearnerProfileIn.model_fields}
        rules.LearnerProfileIn.model_validate(kept)
    about = profile(visitor())["about"]
    for change in ({"interests": ["nothing"]}, {"department": "zz"}, {"country_code": "ZZ"}):
        person = visitor()
        response = person.post("/auth/guest", {**profile(person), "about": {**about, **change}})
        assert code_of(response) == (422, "invalid_input")


def test_a_few_resources_are_saved(visitor: Visitor, db: Session) -> None:
    with db.begin():
        db.add_all(
            Resource(
                skill_id=uuid.UUID(skill("Python")), title=f"T{n}", publisher="P",
                url=f"https://example.com/{n}", kind="article", level_from=0, level_to=1,
                language="en", checked_on=text("current_date"), retired=n == 0,
            )
            for n in range(5)
        )  # fmt: skip
    enter(visitor)
    assert db.scalar(select(func.count()).select_from(ResourceMark)) == 3


def test_someone_who_is_signed_in_is_asked_to_sign_out(new_person: NewPerson, db: Session) -> None:
    real = new_person()
    before = count_rows(db)
    assert code_of(real.post("/auth/guest", profile(real))) == (409, "signed_in")
    assert count_rows(db) == before
    assert real.get("/me").status_code == 200


def test_entering_again_replaces_the_first_copy(visitor: Visitor, db: Session) -> None:
    guest = enter(visitor)
    before, first = count_rows(db), guest.ids["space"]
    again = guest.post("/auth/guest", profile(guest))
    assert again.status_code == 201
    assert count_rows(db) == before
    assert guest.get(first).status_code == 404


def test_guests_can_be_switched_off(app: FastAPI, new_person: NewPerson) -> None:
    off = create_app(make_settings(guest_mode=False))
    body = profile(new_person())
    person = Person(TestClient(off))
    try:
        nothing = {"available": False, "guests_only": False, "items": []}
        assert person.get("/demo/scenarios").json() == nothing
        for response in (
            person.get("/demo/profile?scenario=beginner"),
            person.post("/auth/guest", body),
            person.post("/demo/reset"),
            person.post("/demo/answer", {"what": "request", "id": str(uuid.uuid4())}),
        ):
            assert code_of(response) == (404, "not_found")
    finally:
        off.state.engine.dispose()


# --- Apart from everyone (C25) ----------------------------------------------------------


def known_ids(db: Session, sandbox: uuid.UUID) -> dict[str, list[str]]:
    """Every identifier in one copy, by table."""
    inside = {
        "users": "sandbox_id = :s",
        "spaces": "sandbox_id = :s",
        "discovery_profiles": "user_id IN (SELECT id FROM users WHERE sandbox_id = :s)",
        "contacts": "sender_id IN (SELECT id FROM users WHERE sandbox_id = :s)",
        "notifications": "user_id IN (SELECT id FROM users WHERE sandbox_id = :s)",
    }
    space = "space_id IN (SELECT id FROM spaces WHERE sandbox_id = :s)"
    member = f"membership_id IN (SELECT id FROM memberships WHERE {space})"
    inside |= dict.fromkeys(("memberships", "requests", "swaps", "sessions", "invites"), space)
    inside |= dict.fromkeys(("member_skills", "goals", "availability"), member)
    found = {"sandboxes": [str(sandbox)]}
    for table, condition in inside.items():
        column = "public_id" if table == "discovery_profiles" else "id"
        query = text(f"SELECT {column} FROM {table} WHERE {condition}")
        found[table] = [str(id_) for id_ in db.scalars(query, {"s": sandbox})]
    return found


def get_paths(app: FastAPI) -> list[str]:
    paths = app.openapi()["paths"]
    return [p.removeprefix("/api/v1") for p, item in paths.items() if "get" in item]


def sandbox_of(db: Session, guest: Person) -> uuid.UUID:
    db.rollback()
    found = db.get_one(User, uuid.UUID(guest.ids["user"])).sandbox_id
    assert found
    return found


def publish(real: Person) -> None:
    """Let a real person look for others, with skills that the guest's people have."""
    skills = [
        {"skill_id": skill(name), "direction": "learn", "level": 0, "target_level": 1,
         "study_together": True}
        for name in ("SQL", "React", "Machine learning")
    ]  # fmt: skip
    names = ("country", "city", "institution", "department", "languages")
    body = {
        "public_name": "Mina", "show": dict.fromkeys(names, False), "usual_times": [],
        "skills": skills,
    }  # fmt: skip
    response = real.put("/me/discovery", body)
    assert response.status_code == 200, response.text


def test_nobody_reaches_a_guest_through_any_route(
    app: FastAPI, visitor: Visitor, world: World, db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    no_limits(monkeypatch)
    one, two = enter(visitor, "exchange"), enter(visitor, "exchange", 1)
    publish(world.organiser)
    theirs = known_ids(db, sandbox_of(db, one))
    secrets = {id_ for ids in theirs.values() for id_ in ids}
    assert one.ids["user"] in secrets
    space = one.ids["space"].removeprefix("/spaces/")
    # Up to 12 of each kind, because the same query protects them all. PEERLOOM_ALL_IDS=1 tries
    # every one, which takes minutes.
    most = None if os.environ.get("PEERLOOM_ALL_IDS") else 12
    ids = [id_ for kind in theirs.values() for id_ in kind[:most]]
    others = {
        "guest": (two, two.ids["space"].removeprefix("/spaces/")),
        "real": (world.organiser, world.space.removeprefix("/spaces/")),
    }
    tried = 0
    for path in get_paths(app):
        names = re.findall(r"\{(\w+)\}", path)
        for who, (person, own_space) in others.items():
            # Their space with anything, and my own space with their things
            for base in (space, own_space) if "space_id" in names else (own_space,):
                rest = [n for n in names if n != "space_id"]
                for id_ in ids if rest or path.endswith("/path") else ids[:1]:
                    url = path.replace("{space_id}", base)
                    for name in rest:
                        url = url.replace(f"{{{name}}}", id_)
                    query = {"to": id_, "to_skill": id_, "scenario": "beginner", "skill_id": id_}
                    if not url.endswith(("path", "profile")):
                        query = {}
                    response = person.get(url, params=query)
                    tried += 1
                    assert response.status_code < 500, (who, url)
                    if base == space or rest:
                        assert response.status_code in {404, 422}, (who, url, response.text)
                    assert not secrets & set(re.findall(r"[0-9a-f-]{36}", response.text)), url
    print(f"\n{tried} reads with {len(ids)} identifiers")
    assert tried > 1000


def test_a_guest_never_sees_real_people(
    app: FastAPI, visitor: Visitor, world: World, db: Session
) -> None:
    guest = enter(visitor, "exchange")
    for id_ in (world.organiser.ids["membership"], world.member.ids["membership"]):
        assert guest.get(f"{guest.ids['space']}/members/{id_}").status_code == 404
        assert guest.get(f"{world.space}/members/{id_}").status_code == 404
        body = {"to": id_, "skill_id": skill("SQL"), "starts_at": "2027-01-15T18:00:00Z"}
        assert guest.post(f"{guest.ids['space']}/requests", body).status_code == 404
        assert guest.post(f"{world.space}/requests", body).status_code == 404
    for path in get_paths(app):
        url = path.replace("{space_id}", guest.ids["space"].removeprefix("/spaces/"))
        if "{" not in url:
            words = guest.get(url).text
            assert "@example.com" not in words
            assert not {"Mina", "Sol"} & set(re.findall(r"[A-Z]\w+", words)), url


def test_what_a_guest_may_not_do(visitor: Visitor, world: World, db: Session) -> None:
    guest = enter(visitor, "mentor")
    space, me = guest.ids["space"], guest.get(guest.ids["space"]).json()["my_membership_id"]
    before = count_rows(db)
    code = invite(world.organiser, world.space)["code"]
    word = {"current_password": "anything at all"}
    refused = {
        "sample_account": [
            guest.post("/me/password", {**word, "new_password": "something longer"}),
            guest.post("/me/email", {**word, "email": "new@example.com"}),
            guest.post("/me/delete", word),
            guest.post("/auth/sign-out-others"),
            guest.patch("/me", {"display_name": "X"}),
            guest.post("/spaces", {"name": "Mine"}),
            guest.post("/invites/accept", {"code": code}),
        ],
        "not_allowed": [
            guest.get(f"{space}/invites"),
            guest.post(f"{space}/invites", {}),
            guest.patch(f"{space}/members/{me}", {"role": "organiser"}),
            guest.patch(space, {"name": "Mine"}),
            guest.post(f"{space}/skills", {"name": "Welding", "area": "Making"}),
        ],
    }
    for reason, responses in refused.items():
        assert [code_of(r) for r in responses] == [(403, reason)] * len(responses)
    after = count_rows(db)
    assert {t: n for t, n in after.items() if t not in {"invites", "events"}} == {
        t: n for t, n in before.items() if t not in {"invites", "events"}
    }


def invite_into(db: Session, guest: Person) -> str:
    """An invite that no guest can make, because none of them is an organiser."""
    code = security.new_invite_code()
    space = uuid.UUID(guest.ids["space"].removeprefix("/spaces/"))
    db.rollback()
    olu = db.scalars(select(Membership).where(Membership.role == "organiser")).one()
    db.add(
        Invite(
            space_id=space,
            created_by=olu.user_id,
            code_hash=security.hash_token(security.normalise_invite_code(code)),
            expires_at=func.now() + timedelta(days=1),
            max_uses=5,
        )
    )
    db.commit()
    return code


def test_a_real_person_cannot_join_a_copy(
    visitor: Visitor, new_person: NewPerson, db: Session
) -> None:
    guest, real = enter(visitor), new_person()
    before = count_rows(db)
    code = invite_into(db, guest)
    response = real.post("/invites/accept", {"code": code})
    assert code_of(response) == (404, "invite_not_valid")
    assert real.get("/spaces").json()["items"] == []
    assert count_rows(db) == {**before, "invites": 1}


@pytest.mark.parametrize("role", ["member", "organiser"])
def test_the_shared_demo_never_opens_a_copy(
    app: FastAPI, visitor: Visitor, db: Session, role: Role
) -> None:
    enter(visitor)
    with pytest.raises(service.Problem, match="has not been loaded"):
        accounts.find_demo_user(db, role)
    with app.state.session_factory.begin() as session:
        sample.load_sample(session)
    db.rollback()
    assert accounts.find_demo_user(db, role).sandbox_id is None


def test_the_shared_sample_and_guests_do_not_touch(
    app: FastAPI, visitor: Visitor, world: World, db: Session
) -> None:
    with app.state.session_factory.begin() as session:
        sample.load_sample(session)
    shared = select(User.id).where(User.is_sample, User.sandbox_id.is_(None)).order_by(User.id)
    before = list(db.scalars(shared))
    guest = enter(visitor, "exchange")
    guest.post(f"{guest.ids['space']}/me/goals", {"text": "X", "skill_id": skill("SQL")})
    with app.state.session_factory.begin() as session:
        sample.load_sample(session)
    assert guest.get("/me").status_code == 200  # A reload leaves guests alone.
    assert len(guest.get(f"{guest.ids['space']}/members?limit=100").json()["items"]) == 65
    db.rollback()
    assert list(db.scalars(shared)) == before
    assert world.member.get(world.space).status_code == 200


def test_the_shared_sample_is_the_same_after_guests(
    app: FastAPI, visitor: Visitor, db: Session
) -> None:
    with app.state.session_factory.begin() as session:
        sample.load_sample(session)
    guest = enter(visitor)
    guest.post("/demo/reset")
    guest = enter(visitor, "helper")
    with app.state.session_factory.begin() as session:
        for id_ in session.scalars(select(Sandbox.id)).all():
            service._remove(session, id_)
    assert snapshot(db) == FINGERPRINT


# --- Answers from invented people -------------------------------------------------------


def answer(guest: Person, what: str, id_: str) -> Any:
    return guest.post("/demo/answer", {"what": what, "id": id_})


def test_the_partner_accepts_a_request(visitor: Visitor) -> None:
    guest = enter(visitor)
    space = guest.ids["space"]
    body = {
        "to": guest.ids["partner"], "skill_id": skill("Python"),
        "starts_at": "2027-01-12T13:30:00Z",  # Tuesday, 19:00 in Kolkata
    }  # fmt: skip
    asked = guest.post(f"{space}/requests", body)
    assert asked.status_code == 201, asked.text
    assert answer(guest, "request", asked.json()["id"]).status_code == 204
    coming = guest.get(f"{space}/sessions?when=upcoming").json()["items"]
    assert (coming[0]["teacher"]["display_name"], coming[0]["status"]) == ("Chen", "confirmed")
    again = answer(guest, "request", asked.json()["id"])
    assert code_of(again) == (409, "already_accepted")


def test_the_partner_accepts_a_swap(visitor: Visitor) -> None:
    guest = enter(visitor, "exchange")
    space = guest.ids["space"]
    body = {
        "to": guest.ids["partner"],
        "learn": {"skill_id": skill("SQL"), "starts_at": "2027-01-20T04:30:00Z"},
        "teach": {"skill_id": skill("Python"), "starts_at": "2027-01-20T05:30:00Z"},
    }
    swap = guest.post(f"{space}/swaps", body)
    assert swap.status_code == 201, swap.text
    assert answer(guest, "swap", swap.json()["id"]).status_code == 204
    times = [s["starts_at"] for s in guest.get(f"{space}/sessions?when=upcoming").json()["items"]]
    assert {"2027-01-20T04:30:00Z", "2027-01-20T05:30:00Z"} <= set(times)


@pytest.mark.parametrize("code", ["beginner", "helper"])
def test_the_waiting_session_can_be_confirmed(visitor: Visitor, clock: Clock, code: str) -> None:
    guest = enter(visitor, code)
    space = guest.ids["space"]
    [session] = [
        s for s in guest.get(f"{space}/sessions?when=past").json()["items"]
        if s["status"] == "confirmed"
    ]  # fmt: skip
    assert code_of(answer(guest, "session", session["id"])) == (409, "already_answered")
    done = guest.post(f"{space}/sessions/{session['id']}/reflections", {"happened": True})
    assert done.json()["status"] == "completed"

    [coming] = guest.get(f"{space}/sessions?when=upcoming").json()["items"]
    assert code_of(answer(guest, "session", coming["id"])) == (409, "not_finished")


def test_the_other_person_confirms_too(visitor: Visitor, clock: Clock, db: Session) -> None:
    guest = enter(visitor)
    space = guest.ids["space"]
    [coming] = guest.get(f"{space}/sessions?when=upcoming").json()["items"]
    with db.begin():  # As if two days had passed
        moved = timedelta(days=3)
        id_ = uuid.UUID(coming["id"])
        s = LearningSession
        db.execute(
            update(s).where(s.id == id_).values(
                starts_at=s.starts_at - moved, ends_at=s.ends_at - moved
            )
        )  # fmt: skip
    guest.post(f"{space}/sessions/{id_}/reflections", {"happened": True})
    assert answer(guest, "session", str(id_)).status_code == 204
    assert guest.get(f"{space}/sessions/{id_}").json()["status"] == "completed"


def test_only_a_guest_gets_answers_and_only_about_their_own_things(
    visitor: Visitor, new_person: NewPerson, db: Session
) -> None:
    one, two, real = enter(visitor), enter(visitor), new_person()
    [theirs] = one.get(f"{one.ids['space']}/requests?box=received").json()["items"]
    assert code_of(answer(real, "request", theirs["id"])) == (403, "not_a_guest")
    assert code_of(real.post("/demo/reset")) == (403, "not_a_guest")
    for what in ("request", "swap", "session", "contact"):
        assert code_of(answer(two, what, theirs["id"])) == (404, "not_found")
    # It is the guest's own turn, so the other person cannot answer.
    assert code_of(answer(one, "request", theirs["id"])) == (403, "not_allowed")


def test_someone_abroad_agrees_to_connect(visitor: Visitor, app: FastAPI, db: Session) -> None:
    before = count_rows(db)
    guest = enter(visitor, "international")
    body = {"to": guest.ids["partner"], "skill_id": skill("React"), "kind": "learn_from"}
    contact = guest.post("/contacts", body)
    assert contact.status_code in {200, 201}, contact.text
    assert answer(guest, "contact", contact.json()["id"]).status_code == 204
    [pair] = guest.get("/pairs").json()["items"]
    space = f"/spaces/{pair['space_id']}"
    assert guest.get(space).status_code == 200
    # The same rule on names as for real people (D90)
    shown = "SELECT shown_name FROM memberships WHERE space_id = :id"
    names = set(db.scalars(text(shown), {"id": pair["space_id"]}))
    assert None not in names
    assert pair["partner"]["display_name"] in names
    db.rollback()
    asked = guest.post(
        f"{space}/requests",
        {
            "to": pair["partner"]["id"],
            "skill_id": skill("React"),
            "starts_at": "2027-01-19T17:00:00Z",
        },
    )
    assert asked.status_code == 201, asked.text
    assert answer(guest, "request", asked.json()["id"]).status_code == 204
    # The pair and its history belong to the copy, so they go with it.
    with app.state.session_factory.begin() as session:
        service._remove(session, sandbox_of(db, guest))
    assert count_rows(db) == before


# --- The end of a copy (C26) ------------------------------------------------------------


def use(guest: Person) -> None:
    """Change something of every kind that a guest can change."""
    space = guest.ids["space"]
    received = guest.get(f"{space}/requests?box=received").json()["items"]
    [waiting] = [r for r in received if r["status"] == "pending"]
    assert guest.post(f"{space}/requests/{waiting['id']}/accept").status_code == 201
    offers(guest, space, "Rust")
    wants(guest, space, "Spanish")
    free(guest, space, (0, "10:00", "12:00"))
    goal = guest.post(f"{space}/me/goals", {"text": "X", "skill_id": skill("Spanish")})
    assert goal.status_code == 201
    guest.get(f"{space}/suggestions")
    for session in guest.get(f"{space}/sessions?when=upcoming").json()["items"]:
        guest.post(f"{space}/sessions/{session['id']}/cancel", {"version": session["version"]})


@pytest.mark.parametrize("code", ["exchange", "helper"])
def test_reset_makes_the_same_copy_again(visitor: Visitor, db: Session, code: str) -> None:
    guest = enter(visitor, code, name="Ada")
    before, old = count_rows(db), dict(guest.ids)
    skills = guest.get(f"{guest.ids['space']}/me/skills").json()["items"]
    use(guest)
    again = guest.post("/demo/reset")
    assert again.status_code == 201, again.text
    remember(guest, again.json())
    assert count_rows(db) == before
    assert guest.ids["name"] == old["name"]
    assert guest.ids["space"] != old["space"]
    assert guest.get(old["space"]).status_code == 404
    assert guest.get("/me").json()["user"]["display_name"] == "Ada"
    now = guest.get(f"{guest.ids['space']}/me/skills").json()["items"]
    assert [(s["skill"]["name"], s["level"]) for s in now] == [
        (s["skill"]["name"], s["level"]) for s in skills
    ]


def test_pressing_reset_twice(visitor: Visitor, db: Session) -> None:
    guest = enter(visitor)
    before = count_rows(db)
    with ThreadPoolExecutor(2) as pool:
        tokens = dict(guest.client.cookies)
        twins = [Person(TestClient(guest.client.app, cookies=tokens), guest.csrf) for _ in "ab"]
        made = sorted(r.status_code for r in pool.map(lambda p: p.post("/demo/reset"), twins))
    assert made[0] == 201
    assert made[1] in {401, 409}
    assert count_rows(db) == before


@pytest.mark.parametrize(
    ("steps", "open_after"),
    [
        ([timedelta(minutes=119)], True),
        ([timedelta(minutes=121)], False),
        ([timedelta(minutes=100)] * 4, True),  # Used all the time
        ([timedelta(minutes=100)] * 5, False),  # Over eight hours
    ],
)
def test_a_copy_ends(
    visitor: Visitor, clock: Clock, steps: list[timedelta], open_after: bool
) -> None:
    guest = enter(visitor)
    for step in steps:
        clock.time += step
        response = guest.get("/me")
    assert response.status_code == (200 if open_after else 401)
    if not open_after:
        assert code_of(guest.post("/demo/reset")) == (401, "not_signed_in")


def test_use_is_noted_once_a_minute(visitor: Visitor, clock: Clock, db: Session) -> None:
    guest, entered = enter(visitor), clock.time
    used = select(Sandbox.last_used_at)
    for seconds, noted in ((59, entered), (61, entered + timedelta(seconds=61))):
        clock.time = entered + timedelta(seconds=seconds)
        assert guest.get("/me").status_code == 200
        db.rollback()
        assert db.scalar(used) == noted


def test_what_me_says_about_a_guest(
    app: FastAPI, visitor: Visitor, new_person: NewPerson, clock: Clock, db: Session
) -> None:
    guest, real = enter(visitor, "mentor"), new_person()
    found = service.guest_of(db, db.get_one(User, uuid.UUID(guest.ids["user"])))
    assert found
    assert (found.scenario, f"/spaces/{found.space_id}") == ("mentor", guest.ids["space"])
    assert found.expires_at == clock.time + 2 * HOUR
    other = db.scalars(select(User).where(User.email == real.email)).one()
    assert service.guest_of(db, other) is None
    assert service.still_open(db, other)
    assert guest.get("/me").json()["guest"]["scenario"] == "mentor"
    assert real.get("/me").json()["guest"] is None


def test_nothing_is_left_of_expired_copies(
    visitor: Visitor, world: World, clock: Clock, db: Session, monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:  # fmt: skip
    no_limits(monkeypatch)
    before = count_rows(db)
    for code in CODES:
        use_or_not = enter(visitor, code)
        if code in {"exchange", "helper"}:
            use(use_or_not)
    clock.time += 3 * HOUR
    late = enter(visitor)  # Removes five of the six
    assert db.scalar(select(func.count()).select_from(Sandbox)) == 2
    monkeypatch.setattr(cli, "get_settings", make_settings)
    assert cli.main(["guests", "clean"]) == 0
    assert "Removed 1 expired guest copy." in capsys.readouterr().out
    assert late.get("/me").status_code == 200
    clock.time += 3 * HOUR
    assert cli.main(["guests", "clean"]) == 0
    assert count_rows(db) == before


def test_a_copy_that_cannot_be_removed_stops_nobody(
    app: FastAPI, visitor: Visitor, clock: Clock, db: Session
) -> None:
    """For example because someone is still using it, or because of history without a space."""
    stuck, busy, plain = enter(visitor), enter(visitor), enter(visitor)
    with db.begin():
        user = uuid.UUID(stuck.ids["user"])
        db.add(Event(space_id=None, actor_id=user, type="x", subject_id=user))
    clock.time += 3 * HOUR
    held = sandbox_of(db, busy)
    db.execute(select(Sandbox.id).where(Sandbox.id == held).with_for_update())
    enter(visitor)
    with app.state.session_factory() as other:
        left = set(other.scalars(select(Sandbox.id)))
    assert held in left
    assert len(left) == 3  # Two that could not go, and the new one
    assert plain.get("/me").status_code == 401
    db.rollback()


# --- Limits -----------------------------------------------------------------------------


def test_places_run_out(visitor: Visitor, clock: Clock, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(service, "MAX_GUESTS", 2)
    first, _ = enter(visitor), enter(visitor)
    person = visitor()
    body = profile(person)
    assert code_of(person.post("/auth/guest", body)) == (503, "demo_full")
    assert first.post("/demo/reset").status_code == 201  # Nobody loses the place they have.
    clock.time += 3 * HOUR
    assert person.post("/auth/guest", body).status_code == 201


def test_many_enter_at_once(
    app: FastAPI, visitor: Visitor, db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(service, "MAX_GUESTS", 5)
    body = profile(visitor())
    people = [visitor() for _ in range(12)]
    with ThreadPoolExecutor(12) as pool:
        answers = list(pool.map(lambda p: p.post("/auth/guest", body).status_code, people))
    assert sorted(answers) == [201] * 5 + [503] * 7
    assert db.scalar(select(func.count()).select_from(Sandbox)) == 5
    assert db.scalar(select(func.count()).select_from(User)) == 5 * 75


def test_new_guests_from_one_address_are_limited(visitor: Visitor) -> None:
    person = visitor()
    body = profile(person)
    codes = [person.post("/auth/guest", {**body, "name": ""}).status_code for _ in range(21)]
    assert codes == [422] * 20 + [429]


def test_changes_of_one_guest_are_counted(visitor: Visitor, db: Session) -> None:
    one, two = (db.get_one(User, uuid.UUID(enter(visitor).ids["user"])) for _ in "ab")
    allowed, _ = ratelimit.LIMITS["guest_changes"]
    assert allowed == 120
    for _ in range(allowed):
        service.count_change(db, one)
    with pytest.raises(service.Problem, match="Too many changes"):
        service.count_change(db, one)
    service.count_change(db, two)


def test_changes_of_one_guest_are_limited(
    visitor: Visitor, monkeypatch: pytest.MonkeyPatch
) -> None:
    guest = enter(visitor)
    monkeypatch.setitem(ratelimit.LIMITS, "guest_changes", (3, timedelta(minutes=10)))
    path = f"{guest.ids['space']}/me"
    codes = [guest.patch(path, {"weekly_limit": n}).status_code for n in range(2, 6)]
    assert codes == [200, 200, 200, 429]
    assert guest.get("/me").status_code == 200


# --- Speed (C26) ------------------------------------------------------------------------


@pytest.fixture
def crowded(visitor: Visitor, monkeypatch: pytest.MonkeyPatch) -> None:
    no_limits(monkeypatch)
    monkeypatch.setattr(service, "MAX_GUESTS", 1000)
    with ThreadPoolExecutor(4) as pool:
        list(pool.map(lambda n: enter(visitor, CODES[n % 6], n), range(200)))


def test_entering_is_fast_with_200_guests(
    crowded: None, visitor: Visitor, db: Session, clock: Clock
) -> None:
    """Half of the entries also remove five expired copies each."""
    assert db.scalar(select(func.count()).select_from(Sandbox)) == 200
    person = visitor()
    bodies = [profile(person, CODES[n % 6], n) for n in range(40)]
    times = []
    for number, body in enumerate(bodies):
        if number == 20:
            old = select(Sandbox.id).order_by(Sandbox.created_at, Sandbox.id).limit(100)
            db.rollback()
            db.execute(update(Sandbox).where(Sandbox.id.in_(old)).values(expires_at=clock.time))
            db.commit()
        newcomer = visitor()
        start = time.perf_counter()
        assert newcomer.post("/auth/guest", body).status_code == 201
        times.append(time.perf_counter() - start)
    times.sort()
    middle, slow = times[20], times[37]  # 95 of 100
    print(f"\nWith 200 guests: median {middle * 1000:.0f} ms, 95% within {slow * 1000:.0f} ms")
    assert db.scalar(select(func.count()).select_from(Sandbox)) == 140
    assert slow < 2


def test_visitors_behind_a_proxy_are_counted_apart(
    app: FastAPI, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Without this, everyone behind a host's proxy would share one limit."""
    monkeypatch.setitem(ratelimit.LIMITS, "guest_address", (1, timedelta(hours=1)))
    monkeypatch.setenv("RENDER_EXTERNAL_URL", "https://demo.example")
    settings = make_settings(
        environment="production",
        guests_only=True,
        guest_mode=True,
        address_header="CF-Connecting-IP",
    )
    assert settings.allowed_origins == ["https://demo.example"]
    assert settings.discovery is False  # Off, unless someone switches it on.
    demo = create_app(settings)

    def enters(address: str, forwarded: str) -> int:
        client = TestClient(demo, base_url="https://demo.example")
        body = client.get(API + "/demo/profile?scenario=exchange").json()
        headers = {
            "CF-Connecting-IP": address,
            "X-Forwarded-For": forwarded,  # Anyone can write this one, so it is not used.
            "Origin": "https://demo.example",
        }
        return client.post(API + "/auth/guest", json=body, headers=headers).status_code

    assert enters("192.0.2.1", "198.51.100.1") == 201
    assert enters("192.0.2.1", "198.51.100.2") == 429
    assert enters("192.0.2.2", "198.51.100.1") == 201
    demo.state.engine.dispose()


def test_counts_of_addresses_are_deleted_without_a_sign_in(
    app: FastAPI, visitor: Visitor, db: Session
) -> None:
    """The privacy page promises it, and a server for guests only has no sign-in to do it."""
    r = ratelimit.RateLimit
    old, fresh = b"old", b"fresh"
    with db.begin():
        now = datetime.now(UTC)
        db.add(r(key_hash=old, window_start=now - timedelta(hours=25), count=1))
        db.add(r(key_hash=fresh, window_start=now - timedelta(hours=1), count=1))
    enter(visitor)
    left = set(db.scalars(select(r.key_hash).where(r.key_hash.in_([old, fresh]))))
    assert left == {fresh}


def test_a_demonstration_server_has_no_real_accounts(app: FastAPI) -> None:
    """The only production setting that allows guests, so nobody real can be among them."""
    demo = create_app(
        make_settings(
            environment="production",
            allowed_origins=["https://demo.example"],
            guests_only=True,
            guest_mode=True,
            discovery=True,
        )
    )
    client = TestClient(demo, base_url="https://demo.example")
    body = {"display_name": "A", "email": "a@example.com", "password": PASSWORD}
    refused = client.post(API + "/auth/register", json=body)
    assert (refused.status_code, refused.json()["code"]) == (403, "guests_only")
    offered = client.get(API + "/demo/scenarios").json()
    assert (offered["available"], offered["guests_only"]) == (True, True)
    demo.state.engine.dispose()
