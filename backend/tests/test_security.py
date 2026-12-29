"""Attempts to misuse the API. Internal checks, not an independent audit."""

import json
import re
import uuid
from collections.abc import Iterator
from datetime import timedelta
from pathlib import Path
from typing import Any

import pytest
from fastapi import FastAPI
from sqlalchemy import select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models import User
from app.ratelimit import LIMITS
from app.web import MAX_BODY
from tests.booking import AT, HOUR, ask, book, cancel, free, offers, ok, stored, wants
from tests.conftest import API, PASSWORD, Clock, NewPerson, Person, World, code_of, crowd, skill
from tests.test_permissions import CASES, fill_in, own, with_id

ACCOUNT = [
    ("/auth/register", {"display_name": "A", "email": "a@b.co", "password": PASSWORD}),
    ("/auth/sign-in", {"email": "a@b.co", "password": PASSWORD}),
    ("/auth/demo", {"role": "member"}),
    ("/me/password", {"current_password": "x", "new_password": PASSWORD}),
    ("/me/email", {"current_password": "x", "email": "c@b.co"}),
    ("/me/delete", {"current_password": "x"}),
    ("/spaces", {"name": "A", "time_zone": "UTC"}),
    ("/invites/accept", {"code": "AAAA"}),
]
MARK = "zq7mark"
NASTY: list[Any] = [
    None, True, -1, 2**31, 2**63, 10**400, 1.5, "", " ", [], {}, [[]], {"a": 1},
    f"{MARK}\x00", "\ud800", "\u202e" + MARK, f"{MARK}'; DROP TABLE users; --",
    f"<script>{MARK}</script>", "../../etc/passwd", "%00", "A" * 5000, "\U0010ffff" * 50,
    "0001-01-01T00:00:00+14:00", "9999-12-31T23:59:59-14:00", "2027-02-30T00:00:00Z",
    str(uuid.UUID(int=0)), "javascript:alert(1)", "https://" + "a" * 600,
]  # fmt: skip


@pytest.fixture(autouse=True)
def fixed(clock: Clock) -> Clock:
    return clock


def raw(body: Any) -> bytes:
    return json.dumps(body, ensure_ascii=True).encode()


def spoiled(body: dict[str, Any]) -> Iterator[Any]:
    """The same body with one part replaced by something unexpected, at any depth."""
    yield from (None, [], "text", 7, [body])
    for name, value in body.items():
        for bad in NASTY:
            yield {**body, name: bad}
        yield {k: v for k, v in body.items() if k != name}
        if isinstance(value, dict):
            yield from ({**body, name: inner} for inner in spoiled(value))
        if isinstance(value, list) and value:
            yield from ({**body, name: [inner]} for inner in spoiled(value[0]))
    for extra in ("id", "user_id", "space_id", "role", "is_sample", "status", "teacher_id"):
        yield {**body, extra: body.get(extra, "organiser"), f"{extra}_": 1}


def check(response: Any) -> None:
    assert response.status_code < 500, (response.request.content[:300], response.text)
    if response.status_code >= 400:
        assert response.headers["content-type"] == "application/problem+json"
        assert {"title", "status", "code"} <= response.json().keys()
        assert MARK not in response.text  # Nothing sent is ever repeated.


# --- Input ------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("method", "path", "action", "body", "kind"),
    [c for c in CASES if c.values[3] or "{" in str(c.values[1])],
)
def test_strange_input_is_refused_and_never_breaks(
    world: World, method: str, path: str, action: Any, body: Any, kind: str
) -> None:
    person = world.organiser
    id_ = own(person, world)[kind]
    target = API + world.space + fill_in(path, id_)
    headers = {"X-CSRF-Token": person.csrf, "Content-Type": "application/json"}
    for bad in spoiled(with_id(body, id_)) if body else ():
        headers["Idempotency-Key"] = str(uuid.uuid4())
        check(person.client.request(method, target, content=raw(bad), headers=headers))
    for bad_id in ("x", "0", "%00", "..%2f..", "' OR 1=1", "é", "A" * 3000):
        if "{" in path:
            check(person.call(method, world.space + fill_in(path, bad_id), body))
    assert person.get(world.space).status_code == 200


@pytest.mark.parametrize(("path", "body"), ACCOUNT, ids=[path for path, _ in ACCOUNT])
def test_strange_account_input_never_breaks(
    new_person: NewPerson, path: str, body: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr("app.ratelimit.LIMITS", dict.fromkeys(LIMITS, (10**6, timedelta(1))))
    person = new_person()
    for bad in spoiled(body):
        fresh = Person(person.client, person.csrf)
        headers = {"X-CSRF-Token": person.csrf, "Content-Type": "application/json"}
        check(fresh.client.post(API + path, content=raw(bad), headers=headers))
        if bad is None:
            continue
        # A registration can succeed with an unusual name, and then this browser changes hands.
        me = person.get("/me")
        person.csrf = me.json().get("csrf_token", person.csrf)


def test_strange_questions(world: World) -> None:
    space = world.space
    for path in ("/members", "/skills", "/requests", "/sessions", "/sessions/open",
                 "/suggestions", "/graph"):  # fmt: skip
        for query in ("limit=0", "limit=101", "limit=1e9", "limit=" + "9" * 400, "cursor=x",
                      "cursor=W10=", "cursor=WyJhIiwiYiJd", "cursor=%00", "skill_id=1",
                      "lens=all", "box=x", "when=x", "cursor=" + "A" * 601):  # fmt: skip
            check(world.organiser.get(f"{space}{path}?{query}"))
    for key in ("", "short", "a" * 101, "é" * 10, "with space "):
        headers = {"Idempotency-Key": key.encode()}
        body = {"to": str(uuid.uuid4()), "skill_id": skill("SQL"), "starts_at": AT.isoformat()}
        refused = world.organiser.post(f"{space}/requests", body, headers=headers)
        assert refused.status_code == 422


def test_requests_that_are_too_large(world: World) -> None:
    person = world.organiser
    headers = {"X-CSRF-Token": person.csrf, "Content-Type": "application/json"}
    huge = b'{"name": "' + b"a" * MAX_BODY + b'"}'
    assert code_of(person.client.post(f"{API}/spaces", content=huge, headers=headers)) == (
        413,
        "too_large",
    )

    def pieces() -> Iterator[bytes]:  # Sent without saying how long it is
        yield b'{"name": "'
        for _ in range(200):
            yield b"a" * 1000
        yield b'"}'

    answer = person.client.post(f"{API}/spaces", content=pieces(), headers=headers)
    assert code_of(answer) == (413, "too_large")
    deep = b"[" * 40_000 + b"]" * 40_000
    check(person.client.post(f"{API}/spaces", content=deep, headers=headers))


def test_text_is_stored_and_returned_as_text(world: World, db: Session) -> None:
    name = "<img src=x onerror=alert(1)>'; DROP TABLE users; --"
    ok(world.member.patch("/me", {"display_name": name}))
    found = world.organiser.get(f"{world.space}/members")
    assert name in [m["display_name"] for m in found.json()["items"]]
    assert found.headers["content-type"] == "application/json"
    assert db.scalar(select(User.display_name).where(User.display_name == name)) == name


# --- Protective headers -----------------------------------------------------------------


def test_only_the_public_lists_may_be_stored(world: World) -> None:
    assert world.member.get("/lists").headers["cache-control"] == "public, max-age=3600"
    assert world.member.get("/skills").headers["cache-control"] == "no-store"


def test_every_answer_has_protective_headers(world: World) -> None:
    for answer in (world.member.get("/me"), world.member.get("/nowhere")):
        headers = answer.headers
        assert headers["x-content-type-options"] == "nosniff"
        assert headers["referrer-policy"] == "no-referrer"
        assert headers["cache-control"] == "no-store"
        assert headers["content-security-policy"] == "default-src 'none'; frame-ancestors 'none'"
        assert "access-control-allow-origin" not in headers


# --- Reaching what belongs to someone else ----------------------------------------------


def test_nobody_can_act_for_someone_else(world: World, new_person: NewPerson, db: Session) -> None:
    """A member of the same space who knows every identifier still cannot take part."""
    [eve] = crowd(world, new_person, "Eve")
    space, olu, mina = world.space, world.organiser, world.member
    offers(olu, space, "SQL", "Git")
    offers(mina, space, "Figma")
    asked = ok(ask(mina, olu, space, AT + 24 * HOUR))
    made = book(mina, olu, space, name="Git")
    before = stored(db)
    time = {"starts_at": (AT + 5 * HOUR).isoformat()}
    attempts = [
        *((f"requests/{asked['id']}/{verb}", time if verb == "counter" else None)
          for verb in ("accept", "decline", "withdraw", "counter")),
        *((f"swaps/{asked['id']}/{verb}", None) for verb in ("accept", "decline", "withdraw")),
        (f"sessions/{made['id']}/cancel", {"version": made["version"]}),
        (f"sessions/{made['id']}/keep", None),
        (f"sessions/{made['id']}/reflections", {"happened": True}),
    ]  # fmt: skip
    for path, body in attempts:
        assert code_of(eve.post(f"{space}/{path}", body)) == (404, "not_found"), path
    for path in ("", "/cancellation-preview", "/replacements"):
        answer = eve.get(f"{space}/sessions/{made['id']}{path}")
        assert code_of(answer) == (404, "not_found")
    # The organiser of the space has no more access than anyone else to other people's requests.
    private = ok(ask(eve, mina, space, AT + 48 * HOUR, name="Figma"))
    assert code_of(olu.post(f"{space}/requests/{private['id']}/accept")) == (404, "not_found")
    db.rollback()
    assert stored(db)["sessions"] == before["sessions"]


def test_no_answer_identifies_an_account_or_quotes_private_text(
    world: World, new_person: NewPerson, clock: Clock, db: Session
) -> None:
    """Read everything that everyone can read, and look for what belongs to somebody else."""
    [eve] = crowd(world, new_person, "Eve")
    space, olu, mina = world.space, world.organiser, world.member
    offers(olu, space, "SQL")
    wants(mina, space, "SQL")
    free(olu, space, (2, "17:07", "21:13"), (4, "03:11", "04:19"))
    free(mina, space, (2, "18:00", "20:00"))
    secrets = {
        "olu": ["goal of olu", "note of olu", olu.email],
        "mina": ["goal of mina", "note of mina", mina.email],
        "shared": ["message of mina", "agenda text"],
    }
    for person, name in ((olu, "olu"), (mina, "mina")):
        goal = {"text": f"goal of {name}", "skill_id": skill("SQL")}
        assert person.post(f"{space}/me/goals", goal).status_code == 201
    asked = ok(ask(mina, olu, space, message="message of mina"))
    made = ok(olu.post(f"{space}/requests/{asked['id']}/accept"))
    path = f"{space}/sessions/{made['id']}"
    ok(mina.patch(path, {"version": made["version"], "agenda": "agenda text"}))
    clock.time = AT + 2 * HOUR
    for person, name in ((olu, "olu"), (mina, "mina")):
        ok(person.post(f"{path}/reflections", {"happened": True, "note": f"note of {name}"}))

    accounts = {str(id_) for id_ in db.scalars(select(User.id))}
    reads = [
        "", "/members", "/skills", "/me", "/me/skills", "/me/goals", "/me/availability",
        "/suggestions", f"/suggestions?skill_id={skill('SQL')}", "/graph", "/graph?lens=completed",
        "/graph?lens=help_others", "/requests", "/sessions?when=past", "/sessions/open",
        "/waiting", "/organiser/gaps", "/organiser/unanswered",
        *(f"/members/{p.ids[space]}" for p in (olu, mina, eve)), f"/sessions/{made['id']}",
        f"/graph/path?to={olu.ids[space]}", f"/graph/path?to={mina.ids[space]}",
    ]  # fmt: skip
    for reader, own_name in ((olu, "olu"), (mina, "mina"), (eve, "eve")):
        seen = " ".join(reader.get(space + read).text for read in reads)
        hidden = [s for name, texts in secrets.items() for s in texts
                  if name not in {own_name, "shared"}]  # fmt: skip
        if reader is eve:
            hidden += secrets["shared"]
        if reader is not olu:  # Hours outside the ones they share
            hidden += ["17:07", "21:13", "03:11", "04:19"]
        for secret in hidden:
            assert secret not in seen, (own_name, secret)
        assert not accounts & set(re.findall(r"[0-9a-f-]{36}", seen)), "An account identifier"


# --- What can be inferred about free time -----------------------------------------------


def test_how_much_free_time_can_be_inferred(world: World) -> None:
    """The recorded limit, measured. It follows from showing the hours that two people share."""
    space, helper, asker = world.space, world.organiser, world.member
    offers(helper, space, "SQL")
    wants(asker, space, "SQL")
    week = [(day, "18:00", "19:30") for day in range(6)]
    free(helper, space, *week)

    def shown() -> set[tuple[int, str, str]]:
        items = ok(asker.get(f"{space}/suggestions"))["items"]
        return {
            (t["weekday"], t["start"], t["end"])
            for item in items
            for reason in item["reasons"]
            for t in reason["times"]
        }

    assert shown() == set()  # Nothing is shown before entering any time of one's own.
    free(asker, space, *((day, "00:00", "24:00") for day in range(7)))
    assert len(shown()) == 3  # Someone who claims to be always free sees three times.
    found = set()
    for day in range(7):
        free(asker, space, (day, "00:00", "24:00"))
        found |= shown()
    assert found == set(week)  # Seven questions show the whole week. This is the known limit.

    # A helper can prevent it: with an empty week they are still suggested, and show nothing.
    free(helper, space)
    items = ok(asker.get(f"{space}/suggestions"))["items"]
    assert len(items) == 1
    assert shown() == set()


def test_closed_offers_show_no_free_time(world: World) -> None:
    space, helper, asker = world.space, world.organiser, world.member
    offers(helper, space, "SQL", open_to_requests=False)
    wants(asker, space, "SQL")
    for person in (helper, asker):
        free(person, space, (1, "18:00", "19:30"))
    assert "18:00" not in asker.get(f"{space}/suggestions").text


def test_only_someone_who_was_cancelled_on_sees_replacement_times(
    world: World, new_person: NewPerson, db: Session
) -> None:
    """Cancelling one's own seat does not open a way to look at other people's weeks."""
    [ana] = crowd(world, new_person, "Ana")
    space, me = world.space, world.member
    for helper in (world.organiser, ana):
        offers(helper, space, "SQL")
        free(helper, space, (2, "18:00", "20:00"))
    made = book(me, world.organiser, space)
    cancel(db, me, space, made["id"])
    refused = me.get(f"{space}/sessions/{made['id']}/replacements")
    assert code_of(refused) == (404, "not_found")


# --- The database -----------------------------------------------------------------------


def test_the_database_log_stays_free_of_contents_when_terse(app: FastAPI, db: Session) -> None:
    """What `log_error_verbosity = terse` relies on: the main message names only the rule."""
    add = text(
        "INSERT INTO users (id, display_name, email, time_zone, is_sample)"
        " VALUES (gen_random_uuid(), 'A', :email, 'UTC', false)"
    )
    db.execute(add, {"email": "mark@example.com"})
    with pytest.raises(IntegrityError, match="uq_users_email_lower") as caught:
        db.execute(add, {"email": "MARK@example.com"})
    diag: Any = getattr(caught.value.orig, "diag", None)
    assert "mark@example.com" in diag.message_detail
    assert "mark@example.com" not in diag.message_primary


def test_every_error_code_is_documented() -> None:
    root = Path(__file__).parents[2]
    source = "".join(p.read_text("utf-8") for p in (root / "backend/app").rglob("*.py"))
    codes = set(re.findall(r'(?:Problem|_respond)\(\s*\d{3},\s*"(\w+)"', source))
    codes |= {"origin_refused", "too_large", "http_error", "out_of_date"}
    codes |= {f"already_{s}" for s in ("accepted", "declined", "withdrawn", "expired",
              "completed", "cancelled", "not_held", "unconfirmed")}  # fmt: skip
    assert len(codes) > 50
    contract = (root / "docs/API_CONTRACT.md").read_text("utf-8")
    assert {code for code in codes if f"`{code}`" not in contract} == set()


def test_the_committed_description_is_current(app: FastAPI) -> None:
    """Criterion 4.4. To record a change: python -m app.cli describe > ../docs/api/openapi.json"""
    committed = Path(__file__).parents[2] / "docs/api/openapi.json"
    assert json.loads(committed.read_text("utf-8")) == json.loads(json.dumps(app.openapi()))


def test_the_description_is_complete(app: FastAPI) -> None:
    description = app.openapi()
    for path, methods in description["paths"].items():
        for method, operation in methods.items():
            responses = operation["responses"]
            assert "422" not in responses, path  # Described as a problem, like every refusal
            assert "application/problem+json" in responses["4XX"]["content"]
            good = [code for code in responses if code.startswith("2")]
            assert len(good) == 1, (method, path)
            assert good == ["204"] or responses[good[0]]["content"], path
