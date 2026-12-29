"""Criterion C18: agreeing, blocking, switching off and deleting at the same moment."""

from collections import Counter
from collections.abc import Callable
from threading import Thread
from typing import Any

import httpx2 as httpx
import pytest
from fastapi import FastAPI
from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from app.models import Block, Booking, Contact, DiscoveryProfile, Space, User
from app.network import safety
from app.ratelimit import LIMITS
from tests.booking import ask, book, offers, ok, propose
from tests.conftest import API, PASSWORD, Clock, NewPerson, Person, World, code_of, crowd
from tests.strangers import connect, contact, learn, opt_in, profile, teach
from tests.test_concurrency import together
from tests.test_running_service import running


@pytest.fixture
def two(new_person: NewPerson, db: Session) -> tuple[Person, Person]:
    ana, ben = new_person("Ana"), new_person("Ben")
    opt_in(ana, "Ana", learn("SQL"), teach("Git"))
    opt_in(ben, "Ben", teach("SQL"), learn("Git"))
    db.execute(text("UPDATE users SET created_at = now() - interval '2 days'"))
    db.commit()
    return ana, ben


def state(db: Session) -> tuple[int, int, Counter[str]]:
    """Active pairs, contacts that are accepted, and every contact by status."""
    db.rollback()
    pairs = db.scalar(
        text(
            "SELECT count(*) FROM spaces s WHERE kind = 'pair' AND 2 = (SELECT count(*)"
            " FROM memberships m WHERE m.space_id = s.id AND m.status = 'active')"
        )
    )
    statuses = Counter(db.scalars(select(Contact.status)))
    return pairs or 0, statuses["accepted"], statuses


@pytest.mark.parametrize("_", range(8))
def test_agreeing_twice_makes_one_pair(two: tuple[Person, Person], db: Session, _: int) -> None:
    ana, ben = two
    id_ = ok(contact(ana, ben))["id"]
    accept = lambda: ben.post(f"/contacts/{id_}/accept")  # noqa: E731
    assert sorted(together(accept, accept, accept)) == [200, 409, 409]
    assert state(db)[0] == 1
    assert db.scalar(select(func.count()).select_from(Space)) == 1


@pytest.mark.parametrize("_", range(8))
def test_two_who_ask_each_other_get_one_pair(
    two: tuple[Person, Person], db: Session, _: int
) -> None:
    ana, ben = two
    answers = together(lambda: contact(ana, ben), lambda: contact(ben, ana))
    assert sorted(answers) == [201, 409]
    asked = ben if answers[0] == 201 else ana
    id_ = ok(asked.get("/contacts"))["items"][0]["id"]
    ok(asked.post(f"/contacts/{id_}/accept"))
    assert state(db)[0] == 1
    assert len(ok(ana.get("/pairs"))["items"]) == len(ok(ben.get("/pairs"))["items"]) == 1


@pytest.mark.parametrize("_", range(8))
@pytest.mark.parametrize("who", [0, 1])
@pytest.mark.parametrize("what", ["block", "switch off", "delete"])
def test_agreeing_while_the_other_goes(
    two: tuple[Person, Person], db: Session, what: str, who: int, _: int
) -> None:
    ana, ben = two
    id_ = ok(contact(ana, ben))["id"]
    goes, stays = two[who], two[1 - who]
    acts: dict[str, Callable[[], Any]] = {
        "block": lambda: goes.post("/blocks", {"public_id": stays.ids["public"]}),
        "switch off": lambda: goes.delete("/me/discovery"),
        "delete": lambda: goes.post("/me/delete", {"current_password": PASSWORD}),
    }
    accepted, gone = together(lambda: ben.post(f"/contacts/{id_}/accept"), acts[what])
    pairs, agreed, statuses = state(db)
    assert accepted in {200, 401, 404, 409}
    if what == "block":
        # Whichever came first, the pair is not usable afterwards.
        assert (gone, pairs) == (204, 0)
        assert db.scalar(select(func.count()).select_from(Block)) == 1
    elif what == "switch off":
        assert gone == 204
        assert pairs == agreed == (accepted == 200)
        assert statuses["pending"] == 0
        assert db.scalar(select(func.count()).select_from(DiscoveryProfile)) == 1
    elif gone == 409:  # The pair was made just in time, so the deletion is refused.
        assert (accepted, pairs) == (200, 1)
    else:
        assert (gone, pairs) == (204, 0)
        assert not statuses


@pytest.mark.parametrize("_", range(6))
def test_both_partners_block_at_once(two: tuple[Person, Person], db: Session, _: int) -> None:
    pair = connect(*two)
    ana, ben = two
    space = pair.split("/")[-1]

    def block(me: Person, other: Person) -> Any:
        return me.post("/blocks", {"space_id": space, "membership_id": other.ids[pair]})

    answers = together(lambda: block(ana, ben), lambda: block(ben, ana), lambda: block(ana, ben))
    assert set(answers) <= {204, 404}
    assert answers[1] == 204
    assert state(db)[0] == 0
    assert db.scalar(select(func.count()).select_from(Block)) == 2


@pytest.mark.parametrize("_", range(6))
@pytest.mark.parametrize("what", ["request", "swap", "seat"])
@pytest.mark.parametrize("who", [0, 1])
def test_answering_in_a_community_while_the_other_blocks(
    world: World, new_person: NewPerson, db: Session, clock: Clock, what: str, who: int, _: int
) -> None:
    """Either the session was agreed before the block, or it is refused. Nothing in between."""
    mina, space = world.member, world.space
    cy, dee = crowd(world, new_person, "Cy", "Dee")
    offers(cy, space, "SQL")
    offers(mina, space, "Git")
    if what == "seat":
        row = book(dee, cy, space, seats=2)
        path, answers = f"{space}/sessions/{row['id']}/seats", mina
    else:
        row = ok(ask(mina, cy, space) if what == "request" else propose(mina, cy, space))
        path, answers = f"{space}/{what}s/{row['id']}/accept", cy
    one, other = (mina, cy) if who else (cy, mina)
    body = {"space_id": space.split("/")[-1], "membership_id": other.ids[space]}
    answered, blocked = together(lambda: answers.post(path), lambda: one.post("/blocks", body))
    assert blocked == 204
    assert answered in {200, 201, 404, 409}
    # When the answer was yes, everyone is booked. When it was no, nobody is.
    before = 2 if what == "seat" else 0
    added = {"seat": 1, "request": 2, "swap": 4}[what] if answered in {200, 201} else 0
    db.rollback()
    assert db.scalar(select(func.count()).select_from(Booking)) == before + added
    assert answers.post(path).status_code in {404, 409}


@pytest.mark.parametrize("what", ["request", "seat"])
def test_an_answer_waits_for_a_block_that_has_begun(
    world: World, new_person: NewPerson, app: FastAPI, clock: Clock, what: str
) -> None:
    """The block holds both accounts, so an answer at the same moment sees it."""
    mina, space = world.member, world.space
    cy, dee = crowd(world, new_person, "Cy", "Dee")
    offers(cy, space, "SQL")
    if what == "seat":
        path = f"{space}/sessions/{book(dee, cy, space, seats=2)['id']}/seats"
        answers, refused = mina, (404, "not_found")
    else:
        path = f"{space}/requests/{ok(ask(mina, cy, space))['id']}/accept"
        answers, refused = cy, (409, "not_offered")
    got: list[Any] = []
    with app.state.session_factory() as s:
        me, them = (s.scalars(select(User).where(User.email == p.email)).one() for p in (mina, cy))
        safety.block(s, me, them.id, "Cy")
        thread = Thread(target=lambda: got.append(answers.post(path)))
        thread.start()
        thread.join(0.7)
        assert thread.is_alive()
        s.commit()
        thread.join(10)
    assert code_of(got[0]) == refused


@pytest.mark.parametrize("_", range(6))
def test_a_new_public_name_while_agreeing(two: tuple[Person, Person], db: Session, _: int) -> None:
    ana, ben = two
    id_ = ok(contact(ana, ben))["id"]
    new = profile("Zed", learn("SQL"), teach("Git"))
    answers = together(
        lambda: ben.post(f"/contacts/{id_}/accept"), lambda: ana.put("/me/discovery", new)
    )
    assert answers == [200, 200]
    (pair,) = ok(ben.get("/pairs"))["items"]
    assert pair["partner"]["display_name"] == "Zed"
    assert ok(ben.get(f"/spaces/{pair['space_id']}"))["name"] == "Ben and Zed"


@pytest.mark.parametrize("_", range(5))
def test_the_daily_limit_is_exact(
    two: tuple[Person, Person], new_person: NewPerson, db: Session, _: int
) -> None:
    ana = two[0]
    people = [new_person("T") for _ in range(8)]
    for person in people:
        opt_in(person, "T", teach("SQL"))
    answers = together(*(lambda p=p: contact(ana, p) for p in people))
    assert Counter(answers) == {201: 5, 429: 3}


def test_limits_are_shared_by_two_server_processes(
    two: tuple[Person, Person], new_person: NewPerson
) -> None:
    """Criterion C20."""
    ana = two[0]
    people = [new_person("T") for _ in range(6)]
    for person in people:
        opt_in(person, "T", teach("SQL"))
    allowed = LIMITS["discovery_search"][0]
    with running() as first, running() as second:
        clients = [
            httpx.Client(
                base_url=base + API,
                cookies=dict(ana.client.cookies),
                headers={"X-CSRF-Token": ana.csrf},
            )
            for base in (first, second)
        ]
        searches = [clients[n % 2].get("/discover").status_code for n in range(allowed + 4)]
        assert searches == [200] * allowed + [429] * 4
        sql = learn("SQL")["skill_id"]
        sent = [
            clients[n % 2].post(
                "/contacts",
                json={"to": p.ids["public"], "skill_id": sql, "kind": "learn_from"},
            )
            for n, p in enumerate(people)
        ]
        assert [r.status_code for r in sent] == [201] * 5 + [429]
        assert code_of(sent[-1]) == (429, "too_many_attempts")
        for client in clients:
            client.close()
