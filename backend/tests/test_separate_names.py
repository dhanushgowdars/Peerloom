"""Faults that an independent review found: guests who could not be deleted, and ways to find
out who is behind a public name."""

from collections.abc import Callable
from datetime import timedelta
from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import ratelimit
from app.cli import alembic_config
from app.guests import service as guests
from app.main import create_app
from app.models import Event, Sandbox
from app.readiness import check_database
from seeds.resources import load_resources
from seeds.sample import load_sample
from tests.booking import ask, offers, ok, wants
from tests.conftest import (
    API,
    PASSWORD,
    TEST_DATABASE_URL,
    Clock,
    NewPerson,
    Person,
    World,
    code_of,
    crowd,
    make_settings,
)
from tests.guests import enter
from tests.strangers import about, connect, contact, found, learn, opt_in, teach

Visitor = Callable[[], Person]


def finish_one(person: Person, times: int = 1) -> None:
    path = f"/resources/{ok(person.get('/resources'))['items'][0]['id']}/mark"
    for _ in range(times):
        ok(person.put(path, {"saved": True, "finished": False}))
        ok(person.put(path, {"saved": True, "finished": True}))


def test_a_guest_who_finished_a_resource_is_deleted(
    visitor: Visitor, app: FastAPI, db: Session, clock: Clock
) -> None:
    with app.state.session_factory.begin() as s:
        load_resources(s)
    guest = enter(visitor)
    finish_one(guest)
    assert guest.post("/demo/reset").status_code == 201
    clock.time += timedelta(hours=9)
    assert guests.remove_expired(app.state.session_factory) == 1
    assert db.scalar(select(func.count()).select_from(Sandbox)) == 0


def test_copies_that_cannot_be_removed_do_not_block_the_others(
    visitor: Visitor, app: FastAPI, db: Session, clock: Clock, monkeypatch: pytest.MonkeyPatch
) -> None:
    for _ in range(guests.REMOVED_AT_ONCE + 1):
        enter(visitor)
        clock.time += timedelta(minutes=1)
    query = select(Sandbox.id).order_by(Sandbox.created_at)
    stuck = set(list(db.scalars(query))[: guests.REMOVED_AT_ONCE])
    db.rollback()
    remove = guests._remove

    def fails(session: Session, id_: object) -> None:
        if id_ in stuck:
            session.scalar(select(func.no_such_function()))
        remove(session, id_)  # type: ignore[arg-type]

    monkeypatch.setattr(guests, "_remove", fails)
    clock.time += timedelta(hours=9)
    assert guests.remove_expired(app.state.session_factory, guests.REMOVED_AT_ONCE) == 1
    assert set(db.scalars(select(Sandbox.id))) == stuck


def test_the_sample_can_be_loaded_again_after_a_visit(app: FastAPI) -> None:
    with app.state.session_factory.begin() as s:
        load_resources(s)
        load_sample(s)
    demo = create_app(make_settings(demo_mode=True))
    person = Person(TestClient(demo))
    person.csrf = person.post("/auth/demo", {"role": "member"}).json()["csrf_token"]
    finish_one(person)
    with app.state.session_factory.begin() as s:
        load_sample(s)
    demo.state.engine.dispose()


def test_finishing_again_and_again_is_recorded_once(
    world: World, app: FastAPI, db: Session
) -> None:
    with app.state.session_factory.begin() as s:
        load_resources(s)
    finish_one(world.member, times=3)
    count = select(func.count()).select_from(Event).where(Event.type == "resource.finished")
    assert db.scalar(count) == 1


def names(person: Person, space: str) -> list[str]:
    return [i["person"]["display_name"] for i in ok(person.get(f"{space}/suggestions"))["items"]]


def test_a_block_does_not_tie_a_public_name_to_a_member(
    world: World, new_person: NewPerson
) -> None:
    mina, space = world.member, world.space
    (cy,) = crowd(world, new_person, "Cyreal")
    for person in (world.organiser, cy):
        offers(person, space, "SQL")
    wants(mina, space, "SQL")
    opt_in(mina, "M", learn("SQL"))
    opt_in(cy, "Nightowl", teach("SQL"))
    before, there = names(mina, space), {"space_id": space.split("/")[-1]}

    # By public name: gone from discovery, both ways, and nothing changes in the community
    assert mina.post("/blocks", {"public_id": cy.ids["public"]}).status_code == 204
    assert (found(mina), found(cy)) == ([], [])
    assert names(mina, space) == before
    assert mina.get(f"{space}/members/{cy.ids[space]}").json()["skills"][0]["open_to_requests"]
    assert ask(mina, cy, space).status_code == 201

    # By membership: gone from the community, and nothing changes in discovery
    (block,) = ok(mina.get("/blocks"))["items"]
    assert mina.delete(f"/blocks/{block['id']}").status_code == 204
    assert mina.post("/blocks", {**there, "membership_id": cy.ids[space]}).status_code == 204
    assert "Cyreal" not in names(mina, space)
    assert found(mina) == ["Nightowl"]
    assert mina.get(f"/discover/{cy.ids['public']}").status_code == 200

    # Both can be blocked, and each is listed under the name that was seen
    assert mina.post("/blocks", {"public_id": cy.ids["public"]}).status_code == 204
    assert {b["name"] for b in ok(mina.get("/blocks"))["items"]} == {"Cyreal", "Nightowl"}


def test_agreeing_with_someone_blocked_elsewhere_makes_no_pair(
    world: World, new_person: NewPerson, clock: Clock
) -> None:
    mina, space = world.member, world.space
    (cy,) = crowd(world, new_person, "Cyreal")
    opt_in(mina, "M", teach("SQL"))
    opt_in(cy, "Nightowl", learn("SQL"))
    clock.time += timedelta(days=2)
    body = {"space_id": space.split("/")[-1], "membership_id": cy.ids[space]}
    assert mina.post("/blocks", body).status_code == 204
    waiting = ok(contact(cy, mina))
    refused = mina.post(f"/contacts/{waiting['id']}/accept")
    assert code_of(refused) == (409, "not_taking_contacts")
    assert ok(mina.get("/pairs"))["items"] == []


def test_a_blocked_member_sees_no_contradiction(world: World, new_person: NewPerson) -> None:
    mina, space = world.member, world.space
    (cy,) = crowd(world, new_person, "Cyreal")
    offers(mina, space, "Git")
    wants(cy, space, "Git")
    path = f"{space}/members/{mina.ids[space]}"
    assert ok(cy.get(path))["skills"][0]["open_to_requests"] is True
    body = {"space_id": space.split("/")[-1], "membership_id": cy.ids[space]}
    assert mina.post("/blocks", body).status_code == 204
    (shown,) = ok(cy.get(path))["skills"]
    assert (shown["open_to_requests"], shown["study_together"]) == (False, False)
    assert code_of(ask(cy, mina, space, name="Git")) == (409, "not_offered")


def two(new_person: NewPerson, clock: Clock) -> tuple[Person, Person]:
    a, b = new_person("Anareal"), new_person("Benreal")
    opt_in(a, "Ana", learn("SQL"))
    opt_in(b, "Ben", teach("SQL"))
    clock.time += timedelta(days=2)
    return a, b


def test_a_partner_sees_only_what_discovery_showed(
    new_person: NewPerson, db: Session, clock: Clock
) -> None:
    a, b = two(new_person, clock)
    hidden = {"city": "Hiddencity", "country_code": "IN", "department": "cse", "semester": 3}
    about(db, b, **hidden, languages={"kn": "fluent"}, institution="Hidden College")
    pair = connect(a, b)
    shown = ok(a.get(f"{pair}/members/{b.ids[pair]}"))["about"]
    assert shown.pop("time_zone")  # Needed to agree on times
    assert not any(shown.values()), shown
    opt_in(b, "Ben", teach("SQL"), show="city languages")
    shown = ok(a.get(f"{pair}/members/{b.ids[pair]}"))["about"]
    assert (shown["city"], shown["languages"][0]["code"]) == ("Hiddencity", "kn")
    assert (shown["semester"], shown["institution"]) == (None, None)


@pytest.mark.parametrize("left", [True, False])
def test_a_partner_who_came_back_under_a_new_name_is_not_named(
    new_person: NewPerson, clock: Clock, left: bool
) -> None:
    a, b = two(new_person, clock)
    pair = connect(a, b)
    if left:
        assert b.delete(f"{pair}/members/{b.ids[pair]}").status_code in {200, 204}
    assert b.delete("/me/discovery").status_code == 204
    clock.time += timedelta(days=1)
    opt_in(b, "Stranger", teach("SQL"))
    seen = a.get(f"/discover/{b.ids['public']}")
    assert (ok(seen)["contact"], "Benreal" in seen.text) == (None, False)
    assert code_of(contact(a, b)) == (409, "not_taking_contacts")
    # Blocking the new name changes nothing that shows who it is.
    pairs = a.get("/pairs").text
    assert a.post("/blocks", {"public_id": b.ids["public"]}).status_code == 204
    assert a.get("/pairs").text == pairs


def test_a_demonstration_server_never_opens_a_real_account(
    new_person: NewPerson, app: FastAPI, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setitem(ratelimit.LIMITS, "sign_in_address", (100, timedelta(minutes=1)))
    real = new_person("Realone")
    production: dict[str, Any] = {
        "environment": "production",
        "allowed_origins": ["https://demo.example"],
        "guest_mode": False,
        "discovery": False,
    }
    demo = create_app(make_settings(**{**production, "guests_only": True, "guest_mode": True}))
    ordinary = create_app(make_settings(**production))
    there = Person(TestClient(demo, base_url="https://demo.example"))
    refused = there.post("/auth/sign-in", {"email": real.email, "password": PASSWORD})
    assert code_of(refused) == (403, "guests_only")
    # An earlier session works on an ordinary server, and not on this one.
    token = next(iter(real.client.cookies.jar)).value or ""
    for server, status in ((ordinary, 200), (demo, 401)):
        visitor = TestClient(server, base_url="https://demo.example")
        visitor.cookies.set("__Host-peerloom_session", token)
        assert visitor.get(API + "/me").status_code == status
    checks = check_database(app.state.engine, alembic_config(TEST_DATABASE_URL), guests_only=True)
    assert [c.ok for c in checks if "guests only" in c.text] == [False]
    demo.state.engine.dispose()
    ordinary.state.engine.dispose()
