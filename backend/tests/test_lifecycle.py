"""Changing and deleting an account, and keeping strangers from locking its owner out."""

import uuid
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from threading import Barrier
from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from app import security
from app.accounts import service
from app.errors import Problem
from app.models import (
    Availability,
    Base,
    Event,
    Goal,
    IdempotentResult,
    KnownDevice,
    Membership,
    MemberSkill,
    Recommendation,
    Reflection,
    SessionRequest,
    Space,
    User,
    UserSession,
)
from app.ratelimit import LIMITS
from tests.booking import AT, HOUR, ask, book, events, free, offers, ok, propose, wants
from tests.conftest import (
    API,
    PASSWORD,
    Clock,
    NewPerson,
    Person,
    World,
    code_of,
    crowd,
    invite,
    join,
    make_settings,
    skill,
)
from tests.strangers import contact, learn, opt_in, teach

NEW = "a different long password"
Visitor = Callable[[], Person]


def sign_in(person: Person, email: str, password: str = PASSWORD) -> int:
    response = person.post("/auth/sign-in", {"email": email, "password": password})
    if response.status_code == 200:
        person.csrf = response.json()["csrf_token"]
    return int(response.status_code)


def second_browser(visitor: Visitor, person: Person) -> Person:
    other = visitor()
    assert sign_in(other, person.email) == 200
    return other


CHANGES: dict[str, dict[str, str]] = {
    "/me/password": {"current_password": PASSWORD, "new_password": NEW},
    "/me/email": {"current_password": PASSWORD, "email": "new@example.com"},
}


# --- Password and email -----------------------------------------------------------------


@pytest.mark.parametrize("path", CHANGES)
def test_a_change_signs_out_every_other_browser(
    new_person: NewPerson, visitor: Visitor, db: Session, path: str
) -> None:
    person = new_person()
    other = second_browser(visitor, person)
    copied = dict(person.client.cookies)

    answer = ok(person.post(path, CHANGES[path]))
    person.csrf = answer["csrf_token"]
    assert person.get("/me").status_code == 200
    assert person.patch("/me", {"display_name": "Still here"}).status_code == 200
    assert other.get("/me").status_code == 401
    # The old token of this browser no longer works either, in case someone had copied it.
    thief = visitor()
    thief.client.cookies.update(copied)
    assert thief.get("/me").status_code == 401

    email = CHANGES[path].get("email", person.email)
    password = CHANGES[path].get("new_password", PASSWORD)
    assert sign_in(visitor(), email, password) == 200
    old = (person.email, PASSWORD)
    assert sign_in(visitor(), *old) == 401
    name = "user.password_changed" if path == "/me/password" else "user.email_changed"
    assert events(db)[name] == 1


@pytest.mark.parametrize("path", [*CHANGES, "/me/delete"])
def test_a_signed_in_browser_is_not_enough(
    new_person: NewPerson, db: Session, monkeypatch: pytest.MonkeyPatch, path: str
) -> None:
    person = new_person()
    before = db.scalars(select(User)).one().password_hash
    body = {**CHANGES.get(path, {}), "current_password": "a wrong guess"}
    assert code_of(person.post(path, body)) == (403, "wrong_password")
    assert person.get("/me").json()["user"]["email"] == person.email
    db.rollback()
    assert db.scalars(select(User)).one().password_hash == before
    # Guessing is limited, even with the right password afterwards.
    monkeypatch.setitem(LIMITS, "password_check", (3, timedelta(minutes=15)))
    statuses = [person.post(path, body).status_code for _ in range(3)]
    assert statuses == [403, 403, 429]
    right = {**CHANGES.get(path, {}), "current_password": PASSWORD}
    assert person.post(path, right).status_code == 429


def test_refused_changes(new_person: NewPerson) -> None:
    person, other = new_person(), new_person()

    def email(value: str) -> tuple[int, str]:
        return code_of(person.post("/me/email", {"current_password": PASSWORD, "email": value}))

    assert email(other.email.upper()) == (409, "email_taken")
    assert email("not an address") == (422, "invalid_input")
    body = {"current_password": PASSWORD, "new_password": person.email}
    assert code_of(person.post("/me/password", body)) == (422, "weak_password")
    body["new_password"] = "short"
    refused = person.post("/me/password", body)
    assert code_of(refused) == (422, "invalid_input")
    assert "short" not in refused.text.replace("shorter", "")
    assert person.get("/me").status_code == 200


def test_signing_out_other_browsers(new_person: NewPerson, visitor: Visitor) -> None:
    person = new_person()
    other = second_browser(visitor, person)
    person.csrf = ok(person.post("/auth/sign-out-others"))["csrf_token"]
    assert other.get("/me").status_code == 401
    assert person.patch("/me", {"display_name": "Me"}).status_code == 200


def test_an_old_password_cannot_slip_in_during_a_change(
    new_person: NewPerson, visitor: Visitor, app: FastAPI, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Someone signs in with the old password while it is being changed."""
    person = new_person()
    real = security.verify_password

    def slow(stored: str | None, password: str) -> bool:
        right = real(stored, password)
        monkeypatch.setattr(security, "verify_password", real)
        with app.state.session_factory.begin() as session:
            service.reset_password(session, person.email, NEW)
        return right

    monkeypatch.setattr(security, "verify_password", slow)
    assert sign_in(visitor(), person.email) == 401
    assert sign_in(visitor(), person.email, NEW) == 200


# --- Being locked out by a stranger -----------------------------------------------------


def test_a_stranger_cannot_lock_the_owner_out(
    new_person: NewPerson, visitor: Visitor, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setitem(LIMITS, "sign_in_account", (5, timedelta(minutes=15)))
    owner = new_person()
    ok_ = owner.post("/auth/sign-out")
    assert ok_.status_code == 204
    results = [sign_in(visitor(), owner.email, "guess") for _ in range(8)]
    assert results == [401] * 5 + [429] * 3
    # The browser the owner has used before still works. It has its own limit.
    assert sign_in(owner, owner.email) == 200
    # The known limit: a browser that has never been used has to wait.
    assert sign_in(visitor(), owner.email) == 429


def test_a_known_browser_still_has_a_limit(new_person: NewPerson, visitor: Visitor) -> None:
    owner = new_person()
    results = [sign_in(owner, owner.email, "guess") for _ in range(11)]
    assert results == [401] * 10 + [429]
    assert sign_in(owner, owner.email) == 429


def test_a_known_browser_helps_only_with_its_own_account(
    new_person: NewPerson, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setitem(LIMITS, "sign_in_account", (2, timedelta(minutes=15)))
    attacker, victim = new_person(), new_person()
    results = [sign_in(attacker, victim.email, "guess") for _ in range(4)]
    assert results == [401, 401, 429, 429]


def test_known_browsers_are_few_and_forgotten_with_the_password(
    new_person: NewPerson, visitor: Visitor, db: Session
) -> None:
    person = new_person()
    for _ in range(12):
        second_browser(visitor, person)
    known = select(func.count()).select_from(KnownDevice)
    assert db.scalar(known) == 10
    person.post("/me/password", CHANGES["/me/password"])
    db.rollback()
    assert db.scalar(known) == 1
    tokens = {row.token_hash for row in db.scalars(select(KnownDevice))}
    assert security.hash_token(person.client.cookies["peerloom_device"]) in tokens


def test_the_device_cookie_does_not_sign_anyone_in(new_person: NewPerson, visitor: Visitor) -> None:
    person, thief = new_person(), visitor()
    token = person.client.cookies["peerloom_device"]
    thief.client.cookies.set("peerloom_device", token)
    thief.client.cookies.set("peerloom_session", token)
    assert thief.get("/me").status_code == 401


# --- Deleting an account ----------------------------------------------------------------

DELETE = {"current_password": PASSWORD}


def full_life(world: World, new_person: NewPerson, clock: Clock) -> tuple[Person, dict[str, Any]]:
    """Someone with a profile, a past session, coming sessions, requests and private notes."""
    ana, bo = crowd(world, new_person, "Anasecretname", "Bo")
    space, mina = world.space, world.member
    offers(ana, space, "SQL", "Python")
    offers(bo, space, "Git")
    offers(mina, space, "Figma")
    wants(ana, space, "Git")
    wants(mina, space, "SQL")
    free(ana, space, (2, "18:00", "20:00"))
    free(mina, space, (2, "18:00", "20:00"))
    goal = {"text": "A secret goal", "skill_id": skill("Git")}
    assert ana.post(f"{space}/me/goals", goal).status_code == 201
    past = book(mina, ana, space)
    clock.time = AT + 2 * HOUR
    for person in (ana, mina):
        body = {"happened": True, "note": f"A secret note by {person.ids[space]}"}
        ok(person.post(f"{space}/sessions/{past['id']}/reflections", body))
    assert ok(mina.get(f"{space}/suggestions?skill_id={skill('Python')}"))["items"]
    teaching = book(mina, ana, space, AT + 24 * HOUR)
    learning = book(ana, bo, space, AT + 48 * HOUR, name="Git")
    message = {"message": "A secret message"}
    sent = ok(ask(ana, bo, space, AT + 72 * HOUR, name="Git", **message))
    swapped = ok(propose(mina, ana, space, ("SQL", AT + 96 * HOUR), ("Figma", AT + 98 * HOUR)))
    return ana, {
        "past": past, "teaching": teaching, "learning": learning, "sent": sent, "swap": swapped,
        "bo": bo,
    }  # fmt: skip


def test_deleting_an_account_removes_the_person_and_keeps_the_history(
    world: World, new_person: NewPerson, visitor: Visitor, clock: Clock, db: Session
) -> None:
    ana, made = full_life(world, new_person, clock)
    space, mina, bo = world.space, world.member, made["bo"]
    opt_in(ana, "Anapublicname", teach("SQL"))
    opt_in(bo, "Bo", learn("SQL"))
    ok(contact(ana, bo, "teach"))
    preview = ok(ana.get("/me/deletion-preview"))
    assert preview == {
        "sessions_cancelled": 2, "seats_given_up": 0, "people_affected": 2, "requests_closed": 3,
        "needs_organiser": [], "spaces_closed": [],
        "spaces_left": [{"id": space.split("/")[-1], "name": "Robotics"}],
    }  # fmt: skip
    me = uuid.UUID(ana.ids[space])
    user_id = db.get_one(Membership, me).user_id
    history = db.scalar(select(func.count()).select_from(Event))

    assert ana.post("/me/delete", DELETE).status_code == 204
    assert not ana.client.cookies
    db.rollback()

    # Nothing that identifies the person, or that they wrote in private, is left anywhere.
    everything = "".join(
        str(row) for table in Base.metadata.sorted_tables for row in db.execute(select(table))
    )
    words = ("Anasecretname", "Anapublicname", "secret goal", "secret message", f"note by {me}")
    for secret in (*words, ana.email, ana.ids["public"]):
        assert secret not in everything, secret
    for model in (MemberSkill, Goal, Availability):
        query = select(func.count()).select_from(model).where(model.membership_id == me)
        assert db.scalar(query) == 0
    for table in (UserSession, KnownDevice, IdempotentResult):
        query = select(func.count()).select_from(table).where(table.user_id == user_id)
        assert db.scalar(query) == 0
    r = Recommendation
    about = select(func.count()).select_from(r).where(r.suggested_id == me)
    assert db.scalar(about) == 0
    assert db.scalar(select(func.count()).select_from(Event)) > (history or 0)
    assert db.get_one(User, user_id).password_hash is None

    # Other people keep their own history and notes, and see what was cancelled.
    past = ok(mina.get(f"{space}/sessions/{made['past']['id']}"))
    assert (past["status"], past["teacher"]["display_name"]) == ("completed", "Former member")
    assert past["my_reflection"]["note"].startswith("A secret note")
    assert ok(mina.get(f"{space}/sessions/{made['teaching']['id']}"))["status"] == "cancelled"
    assert ok(bo.get(f"{space}/sessions/{made['learning']['id']}"))["status"] == "cancelled"
    statuses = {r["id"]: r["status"] for r in ok(bo.get(f"{space}/requests"))["items"]}
    assert statuses[made["sent"]["id"]] == "withdrawn"
    assert "Former member" not in mina.get(f"{space}/members").text

    # The address is free again, and signing in with the old password is an ordinary failure.
    assert sign_in(visitor(), ana.email) == 401
    fresh = visitor()
    account = {"display_name": "Ana", "email": ana.email, "password": PASSWORD}
    fresh.csrf = ok(fresh.post("/auth/register", account))["csrf_token"]
    assert ok(fresh.get("/spaces"))["items"] == []


def test_deletion_waits_for_another_organiser(world: World, db: Session) -> None:
    olu, space = world.organiser, world.space
    named = {"id": space.split("/")[-1], "name": "Robotics"}
    assert ok(olu.get("/me/deletion-preview"))["needs_organiser"] == [named]
    refused = olu.post("/me/delete", DELETE)
    assert code_of(refused) == (409, "last_organiser")
    assert refused.json()["spaces"] == [named]
    assert olu.get(space).status_code == 200

    role = {"role": "organiser"}
    ok(olu.patch(f"{space}/members/{world.member.ids[space]}", role))
    assert ok(olu.get("/me/deletion-preview"))["needs_organiser"] == []
    assert olu.post("/me/delete", DELETE).status_code == 204
    assert world.member.get(space).status_code == 200


def test_a_space_with_nobody_left_is_closed(
    new_person: NewPerson, visitor: Visitor, db: Session
) -> None:
    person = new_person()
    made = ok(person.post("/spaces", {"name": "Ana's private space"}))
    code = invite(person, f"/spaces/{made['id']}")["code"]
    preview = ok(person.get("/me/deletion-preview"))
    assert preview["spaces_closed"] == [{"id": made["id"], "name": "Ana's private space"}]
    # Leaving is still refused, because an account that stays could want the space again.
    path = f"/spaces/{made['id']}/members/{made['my_membership_id']}"
    assert code_of(person.delete(path)) == (409, "last_organiser")
    assert person.post("/me/delete", DELETE).status_code == 204
    assert db.get_one(Space, uuid.UUID(made["id"])).name == "Closed space"
    assert events(db)["space.closed"] == 1
    late = new_person("Late")
    assert code_of(late.post("/invites/accept", {"code": code})) == (404, "invite_not_valid")


def test_deletion_covers_every_space(world: World, db: Session) -> None:
    mina = world.member
    join(world.stranger, mina, world.other_space)
    assert len(ok(mina.get("/me/deletion-preview"))["spaces_left"]) == 2
    assert mina.post("/me/delete", DELETE).status_code == 204
    for owner, space in ((world.organiser, world.space), (world.stranger, world.other_space)):
        assert len(ok(owner.get(f"{space}/members"))["items"]) == 1


def test_a_failure_during_deletion_changes_nothing(
    world: World, db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    def fail(*_: Any) -> None:
        raise RuntimeError("the power went out")

    before = [str(row) for row in db.execute(text("SELECT * FROM memberships ORDER BY id"))]
    monkeypatch.setattr("app.accounts.lifecycle.erase", fail)
    assert world.member.post("/me/delete", DELETE).status_code == 500
    db.rollback()
    after = [str(row) for row in db.execute(text("SELECT * FROM memberships ORDER BY id"))]
    assert after == before
    assert world.member.get(world.space).status_code == 200


@pytest.mark.parametrize("_", range(6))
@pytest.mark.parametrize("what", ["join", "rename", "create", "sign in", "book", "delete"])
def test_nothing_survives_a_deletion_at_the_same_moment(
    world: World, visitor: Visitor, db: Session, what: str, _: int
) -> None:
    mina, space = world.member, world.space
    offers(world.organiser, space, "SQL")
    code = invite(world.stranger, world.other_space)["code"]
    asked = ok(ask(mina, world.organiser, space))
    other = second_browser(visitor, mina)
    start = Barrier(2)
    acts: dict[str, Callable[[], Any]] = {
        "join": lambda: other.post("/invites/accept", {"code": code}),
        "rename": lambda: other.patch("/me", {"display_name": "Back again"}),
        "create": lambda: other.post("/spaces", {"name": "New"}),
        "sign in": lambda: visitor().post(
            "/auth/sign-in", {"email": mina.email, "password": PASSWORD}
        ),
        "book": lambda: world.organiser.post(f"{space}/requests/{asked['id']}/accept"),
        "delete": lambda: other.post("/me/delete", DELETE),
    }

    def run(act: Callable[[], Any]) -> int:
        start.wait()
        return int(act().status_code)

    with ThreadPoolExecutor(2) as pool:
        deleted, did = pool.map(run, (lambda: mina.post("/me/delete", DELETE), acts[what]))
    assert did < 500
    if what == "delete":
        assert sorted((deleted, did)) in ([204, 401], [204, 409])
    elif deleted == 409:  # They joined a space just in time, so the deletion is refused.
        assert what in {"join", "create"}
        return
    else:
        assert deleted == 204
    left = db.execute(
        text(
            "SELECT u.display_name, u.password_hash,"
            " (SELECT count(*) FROM memberships m WHERE m.user_id = u.id AND status = 'active'),"
            " (SELECT count(*) FROM user_sessions s WHERE s.user_id = u.id),"
            " (SELECT count(*) FROM bookings b WHERE b.user_id = u.id AND b.status = 'active')"
            " FROM users u WHERE u.deleted_at IS NOT NULL"
        )
    ).all()
    assert [tuple(row) for row in left] == [("Former member", None, 0, 0, 0)]


def test_work_that_began_before_a_deletion_is_stopped(
    world: World, app: FastAPI, db: Session
) -> None:
    """The account was read, and then deleted before the change was made."""
    mina = world.member
    user = db.scalars(select(User).where(User.email == mina.email)).one()
    assert mina.post("/me/delete", DELETE).status_code == 204
    for late in (
        lambda: service.update_user(db, user, {"display_name": "Mina again"}),
        lambda: service.create_space(db, user, name="Late", time_zone="UTC"),
    ):
        with pytest.raises(Problem) as caught:
            late()
        assert caught.value.code == "not_signed_in"


def test_sample_accounts_cannot_be_changed_or_deleted(app: FastAPI, db: Session) -> None:
    from app.main import create_app
    from seeds.sample import load_sample

    with app.state.session_factory.begin() as session:
        load_sample(session)
    demo = create_app(make_settings(demo_mode=True))
    person, second = Person(TestClient(demo)), Person(TestClient(demo))
    for visitor in (person, second):
        visitor.csrf = ok(visitor.post("/auth/demo", {}))["csrf_token"]
    for path, body in {**CHANGES, "/me/delete": DELETE, "/auth/sign-out-others": {}}.items():
        assert code_of(person.post(path, body or None)) == (403, "sample_account")
    assert second.get("/me").status_code == 200
    assert "peerloom_device" not in person.client.cookies
    demo.state.engine.dispose()


def test_leaving_keeps_the_name_and_deletes_the_notes(
    world: World, new_person: NewPerson, clock: Clock, db: Session
) -> None:
    """Membership ends, but the account does not. See D65."""
    ana, made = full_life(world, new_person, clock)
    space = world.space
    assert ana.delete(f"{space}/members/{ana.ids[space]}").status_code == 204
    past = ok(world.member.get(f"{space}/sessions/{made['past']['id']}"))
    assert past["teacher"]["display_name"] == "Anasecretname"
    mine = Reflection.author_id == uuid.UUID(ana.ids[space])
    assert db.scalars(select(Reflection.note).where(mine)).all() == [None]
    r = SessionRequest
    sent = select(r.message).where(r.sender_id == uuid.UUID(ana.ids[space]))
    assert set(db.scalars(sent)) == {None}
    # Returning gives an empty profile and one's own past sessions.
    join(world.organiser, ana, space)
    assert ok(ana.get(f"{space}/me/skills"))["items"] == []
    assert ok(ana.get(f"{space}/sessions?when=past"))["items"]


def test_the_cookies_in_production(app: FastAPI) -> None:
    from app.main import create_app

    settings = make_settings(environment="production", allowed_origins=["https://p.example"])
    production = create_app(settings)
    client = TestClient(production, base_url="https://p.example")
    body = {"display_name": "A", "email": "a@example.com", "password": PASSWORD}
    cookies = client.post(f"{API}/auth/register", json=body).headers.get_list("set-cookie")
    assert [c.split("=")[0] for c in cookies] == [
        "__Host-peerloom_session",
        "__Host-peerloom_device",
    ]
    assert all("Secure" in c and "HttpOnly" in c and "SameSite=lax" in c for c in cookies)
    production.state.engine.dispose()
