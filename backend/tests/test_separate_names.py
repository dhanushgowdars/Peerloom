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
from app.models import Block, Event, Sandbox
from app.readiness import check_database
from seeds.resources import load_resources
from seeds.sample import load_sample
from tests.booking import AT, ask, book, free, offers, ok, propose, wants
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
DAY = timedelta(days=1)
REFUSED = (409, "not_offered")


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


Pick = Callable[[Person, Person], dict[str, str]]


def by_name(space: str) -> dict[str, Pick]:
    """The two ways to name someone: as a member, and as a public person."""
    return {
        "community": lambda _, other: {
            "space_id": space.split("/")[-1],
            "membership_id": other.ids[space],
        },
        "discovery": lambda _, other: {"public_id": other.ids["public"]},
    }


@pytest.mark.parametrize("by", ["me", "them"])
@pytest.mark.parametrize("place", ["community", "discovery"])
def test_a_block_works_everywhere(
    world: World, new_person: NewPerson, db: Session, clock: Clock, place: str, by: str
) -> None:
    """Criterion C46: every list, and every way to ask or agree, in both directions."""
    mina, space = world.member, world.space
    cy, dee = crowd(world, new_person, "Cyreal", "Dee")
    # A second community of the same two
    other = f"/spaces/{ok(mina.post('/spaces', {'name': 'Two', 'time_zone': 'UTC'}))['id']}"
    ok(cy.post("/invites/accept", {"code": ok(mina.post(f"{other}/invites", {}))["code"]}))
    for person in (mina, cy):
        person.ids[other] = ok(person.get(other))["my_membership_id"]
    for where in (space, other):
        for one, taught, wanted in ((mina, "Git", "SQL"), (cy, "SQL", "Git")):
            offers(one, where, taught)
            wants(one, where, wanted)
    opt_in(mina, "M", learn("SQL"), teach("Git"))
    opt_in(cy, "Nightowl", teach("SQL"), learn("Git"))
    clock.time = AT - 2 * DAY
    past = book(mina, cy, space, AT)
    for person in (mina, cy):
        offers(person, space, "Python")
    agreed = book(mina, cy, space, AT + 9 * DAY)
    asked = {
        one.email: ok(ask(one, two, space, AT + 10 * DAY, name=name))["id"]
        for one, two, name in ((mina, cy, "SQL"), (cy, mina, "Git"))
    }
    halves = ("SQL", AT + 11 * DAY), ("Git", AT + 12 * DAY)
    swap = ok(propose(mina, cy, other, *halves))["id"]
    waiting = ok(contact(mina, cy))["id"]
    # Dee cancels, so Mina looks for someone else.
    offers(dee, space, "SQL")
    for person in (mina, cy):
        free(person, space, *((day, "08:00", "20:00") for day in range(7)))
    lost = book(mina, dee, space, AT + 8 * DAY)
    gone = {"version": lost["version"]}
    ok(dee.post(f"{space}/sessions/{lost['id']}/cancel", gone))

    def replaced() -> set[str]:
        items = ok(mina.get(f"{space}/sessions/{lost['id']}/replacements"))["items"]
        return {item["person"]["id"] for item in items}

    clock.time = AT + timedelta(hours=2)
    for person in (mina, cy):
        ok(person.post(f"{space}/sessions/{past['id']}/reflections", {"happened": True}))
    assert found(mina) == ["Nightowl"]
    assert "Cyreal" in names(mina, other)
    assert cy.ids[space] in replaced()

    first, second = (mina, cy) if by == "me" else (cy, mina)
    who = by_name(space)[place](first, second)
    assert first.post("/blocks", who).status_code == 204

    for one, two in ((mina, cy), (cy, mina)):
        assert found(one) == []
        assert one.get(f"/discover/{two.ids['public']}").status_code == 404
        assert code_of(contact(one, two)) == (404, "not_found")
        assert ok(one.get("/contacts"))["items"][0]["status"] == "closed"
        for where in (space, other):
            shown = ok(one.get(f"{where}/suggestions?relationship=any"))["items"]
            assert two.ids[where] not in {item["person"]["id"] for item in shown}
            taught = "SQL" if two is cy else "Git"
            assert code_of(ask(one, two, where, AT + 20 * DAY, name=taught)) == REFUSED
            mine = ("Git", AT + 21 * DAY) if two is cy else ("SQL", AT + 21 * DAY)
            assert code_of(propose(one, two, where, (taught, AT + 20 * DAY), mine)) == REFUSED
            path = f"{where}/graph/path?to={two.ids[where]}"
            assert code_of(one.get(path)) == (404, "not_found")
            # What the two share goes on.
            members = ok(one.get(f"{where}/members"))["items"]
            assert two.ids[where] in {m["id"] for m in members}
            assert one.get(f"{where}/members/{two.ids[where]}").status_code == 200
        request = f"{space}/requests/{asked[two.email]}"
        assert code_of(one.post(f"{request}/accept")) == REFUSED
        later = {"starts_at": (AT + 13 * DAY).isoformat()}
        assert code_of(one.post(f"{request}/counter", later)) == REFUSED
        for row, status in ((past, "completed"), (agreed, "confirmed")):
            assert ok(one.get(f"{space}/sessions/{row['id']}"))["status"] == status
    assert code_of(cy.post(f"{other}/swaps/{swap}/accept")) == REFUSED
    assert code_of(cy.post(f"/contacts/{waiting}/accept")) == (409, "already_closed")
    assert second.get("/blocks").json() == {"items": []}  # The other person is not told.
    assert cy.ids[space] not in replaced()

    # Unblocking removes it completely.
    (row,) = ok(first.get("/blocks"))["items"]
    assert first.delete(f"/blocks/{row['id']}").status_code == 204
    assert (found(mina), found(cy)) == (["Nightowl"], ["M"])
    assert "Cyreal" in names(mina, other)
    db.rollback()
    assert db.scalar(select(func.count()).select_from(Block)) == 0


@pytest.mark.parametrize("first", ["community", "discovery"])
def test_someone_is_blocked_once_by_the_name_first_seen(
    world: World, new_person: NewPerson, db: Session, first: str
) -> None:
    mina, space = world.member, world.space
    (cy,) = crowd(world, new_person, "Cyreal")
    opt_in(mina, "M", learn("SQL"))
    opt_in(cy, "Nightowl", teach("SQL"))
    ways = by_name(space)
    assert mina.post("/blocks", ways[first](mina, cy)).status_code == 204
    # In discovery nobody is there any more. A member still is, and the answer says nothing.
    again = {place: mina.post("/blocks", way(mina, cy)).status_code for place, way in ways.items()}
    assert again == {"community": 204, "discovery": 404}
    seen = {"community": "Cyreal", "discovery": "Nightowl"}[first]
    assert [b["name"] for b in ok(mina.get("/blocks"))["items"]] == [seen]
    assert db.scalar(select(func.count()).select_from(Block)) == 1


def test_a_block_in_a_community_ends_the_pair_of_the_two(
    world: World, new_person: NewPerson, clock: Clock
) -> None:
    mina, space = world.member, world.space
    (cy,) = crowd(world, new_person, "Cyreal")
    opt_in(mina, "M", teach("SQL"))
    opt_in(cy, "Nightowl", learn("SQL"))
    clock.time += timedelta(days=2)
    connect(cy, mina)
    assert mina.post("/blocks", by_name(space)["community"](mina, cy)).status_code == 204
    assert ok(mina.get("/pairs"))["items"] == []
    assert [p["ended"] for p in ok(cy.get("/pairs"))["items"]] == [True]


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
    # The pair keeps the name that it had, also when the new one changes.
    opt_in(b, "Stranger two", teach("SQL"))
    assert [p["partner"]["display_name"] for p in ok(a.get("/pairs"))["items"]] == ["Ben"]
    assert ok(a.get(pair))["name"] == "Ana and Ben"
    # A block works for the whole account (D89), so it ends the pair too.
    assert a.post("/blocks", {"public_id": b.ids["public"]}).status_code == 204
    assert [p["ended"] for p in ok(a.get("/pairs"))["items"]] == ([True] if left else [])


def read_all(person: Person, space: str, **ids: list[str]) -> str:
    """Everything that this person can read, from every GET route there is, as one text."""
    ways = {
        "/spaces/{space_id}/sessions": ("?when=upcoming", "?when=past"),
        "/spaces/{space_id}/requests": ("?box=all",),
        "/spaces/{space_id}/suggestions": ("", "?relationship=any", "?relationship=together"),
        "/spaces/{space_id}/graph": ("?lens=help_me", "?lens=help_others", "?lens=completed"),
        "/spaces/{space_id}/graph/path": tuple(f"?to={id_}" for id_ in ids["membership_id"]),
    }
    texts, app = [], person.client.app
    for path, methods in app.openapi()["paths"].items():  # type: ignore[attr-defined]
        path = path.removeprefix(API)
        if "get" not in methods:
            continue
        for query in ways.get(path, ("",)):
            urls = [path.replace("/spaces/{space_id}", space) + query]
            for name, known in ids.items():
                urls = [u.replace("{" + name + "}", id_) for u in urls for id_ in known]
            for url in dict.fromkeys(urls):
                assert "{" not in url, f"This test must know what to put into {path}"
                texts.append(person.get(url).text)
    return "\n".join(texts)


@pytest.mark.parametrize("ending", ["leave", "block", "delete"])
def test_a_pair_never_shows_the_name_of_the_account(
    new_person: NewPerson, clock: Clock, ending: str
) -> None:
    """Criterion C47: in every answer that the partner can read, whatever happens later."""
    a, b = two(new_person, clock)
    clock.time = AT - 2 * DAY
    pair = connect(a, b)
    for person in (a, b):
        wants(person, pair, "Git")
    offers(b, pair, "Python")
    past, coming = book(a, b, pair), book(a, b, pair, AT + 9 * DAY)
    clock.time = AT + timedelta(hours=2)
    for person in (a, b):
        ok(person.post(f"{pair}/sessions/{past['id']}/reflections", {"happened": True}))
    lost = book(a, b, pair, AT + 5 * DAY)
    gone = {"version": lost["version"]}
    ok(b.post(f"{pair}/sessions/{lost['id']}/cancel", gone))
    ok(ask(a, b, pair, AT + 6 * DAY))
    ok(ask(b, a, pair, AT + 7 * DAY, name="Git", kind="together"))

    def read(name: str) -> None:
        text = read_all(
            a, pair,
            membership_id=[a.ids[pair], b.ids[pair]],
            session_id=[past["id"], coming["id"], lost["id"]],
            public_id=[b.ids["public"]],
        )  # fmt: skip
        for secret in ("Benreal", "Bennew", b.email):
            assert secret not in text, secret
        partner = ok(a.get("/pairs"))["items"][0]["partner"]
        assert partner["display_name"] == name
        assert ok(a.get(pair))["name"] == " and ".join(sorted(["Ana", name]))
        session = ok(a.get(f"{pair}/sessions/{past['id']}"))
        assert session["teacher"]["display_name"] == name
        notices = ok(a.get("/me/notifications"))["items"]
        found = {
            n["person"]["display_name"]
            for n in notices
            if n["person"] and n["space_id"] and not n["kind"].startswith("contact")
        }
        assert found <= {name}

    read("Ben")
    ok(b.patch("/me", {"display_name": "Bennew"}))
    read("Ben")
    opt_in(b, "Benedict", teach("SQL"))
    read("Benedict")
    assert b.delete("/me/discovery").status_code == 204
    read("Benedict")
    if ending == "leave":
        assert b.delete(f"{pair}/members/{b.ids[pair]}").status_code == 204
    elif ending == "block":
        body = {"space_id": pair.split("/")[-1], "membership_id": a.ids[pair]}
        assert b.post("/blocks", body).status_code == 204
        assert [r["name"] for r in ok(b.get("/blocks"))["items"]] == ["Ana"]
    else:
        assert b.post("/me/delete", {"current_password": PASSWORD}).status_code == 204
    read("Former member" if ending == "delete" else "Benedict")


def test_a_shared_community_keeps_the_account_name(
    world: World, new_person: NewPerson, clock: Clock
) -> None:
    mina, space = world.member, world.space
    (cy,) = crowd(world, new_person, "Cyreal")
    opt_in(mina, "M", learn("SQL"))
    opt_in(cy, "Nightowl", teach("SQL"))
    clock.time = AT - 2 * DAY
    pair = connect(mina, cy)
    offers(cy, space, "SQL")
    for where, days in ((space, 1), (pair, 2)):
        asked = ok(ask(mina, cy, where, AT + days * DAY))
        ok(cy.post(f"{where}/requests/{asked['id']}/accept"))
    names_in = {where: ok(mina.get(f"{where}/members"))["items"] for where in (space, pair)}
    assert "Cyreal" in {m["display_name"] for m in names_in[space]}
    assert {m["display_name"] for m in names_in[pair]} == {"M", "Nightowl"}
    # A notice has the name of the place that it is about.
    seen = {
        f"/spaces/{n['space_id']}": n["person"]["display_name"]
        for n in ok(mina.get("/me/notifications"))["items"]
        if n["kind"] == "request_accepted"
    }
    assert seen == {space: "Cyreal", pair: "Nightowl"}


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
