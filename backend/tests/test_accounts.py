from collections.abc import Callable
from datetime import UTC, datetime, timedelta

import pytest
from argon2 import PasswordHasher
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from app import cli
from app.models import Event, User, UserSession
from app.ratelimit import LIMITS
from tests.conftest import (
    API,
    PASSWORD,
    NewPerson,
    Person,
    code_of,
    make_settings,
)

Visitor = Callable[[], Person]
JOIN = {"display_name": "Asha", "email": "asha@example.com", "password": PASSWORD}


def sign_in(person: Person, email: str, password: str = PASSWORD) -> int:
    response = person.post("/auth/sign-in", {"email": email, "password": password})
    if response.status_code == 200:
        person.csrf = response.json()["csrf_token"]
    return int(response.status_code)


def test_register_sign_out_and_sign_in(visitor: Visitor) -> None:
    asha = visitor()
    body = asha.post("/auth/register", {**JOIN, "email": "  Asha@Example.com "}).json()
    assert body["user"]["email"] == "asha@example.com"
    asha.csrf = body["csrf_token"]
    assert asha.get("/me").json() == {**body, "guest": None}

    assert asha.post("/auth/sign-out").status_code == 204
    assert code_of(asha.get("/me")) == (401, "not_signed_in")
    assert sign_in(asha, "ASHA@example.com") == 200
    assert asha.get("/me").status_code == 200


def test_an_email_can_be_used_once(visitor: Visitor) -> None:
    assert visitor().post("/auth/register", JOIN).status_code == 201
    again = visitor().post("/auth/register", {**JOIN, "email": "ASHA@EXAMPLE.COM"})
    assert code_of(again) == (409, "email_taken")


@pytest.mark.parametrize(
    "change",
    [
        {"password": "short"},
        {"password": "x" * 129},
        {"password": "asha@example.com"},
        {"email": "not-an-email"},
        {"email": "a@b@example.com"},
        {"email": "asha@example.com\u0000"},
        {"display_name": "   "},
        {"display_name": "A\u0000sha"},
        {"display_name": "x" * 81},
        {"time_zone": "Mars/Olympus"},
        {"is_sample": True},
        {"role": "organiser"},
    ],
)
def test_bad_registrations_are_refused(visitor: Visitor, change: dict[str, object]) -> None:
    response = visitor().post("/auth/register", {**JOIN, **change})
    assert response.status_code == 422


def test_a_refused_password_is_never_repeated(visitor: Visitor) -> None:
    response = visitor().post("/auth/register", {**JOIN, "password": "tiny-pw"})
    assert response.status_code == 422
    assert "tiny-pw" not in response.text


def test_sign_in_failures_look_the_same(visitor: Visitor) -> None:
    visitor().post("/auth/register", JOIN)
    wrong = visitor().post("/auth/sign-in", {"email": JOIN["email"], "password": "wrong"})
    unknown = visitor().post("/auth/sign-in", {"email": "no@example.com", "password": "wrong"})
    assert code_of(wrong) == (401, "sign_in_failed")
    assert wrong.json() == unknown.json()


def test_only_hashes_are_stored(visitor: Visitor, db: Session) -> None:
    asha = visitor()
    asha.post("/auth/register", JOIN)
    token = asha.client.cookies["peerloom_session"]
    stored = db.scalars(select(User.password_hash)).one()
    assert stored is not None
    assert stored.startswith("$argon2id$")
    session = db.scalars(select(UserSession)).one()
    assert token.encode() not in session.token_hash
    assert len(session.token_hash) == 32


def test_passwords_are_hashed_at_full_strength(real_password_hasher: PasswordHasher) -> None:
    # The first recommendation of RFC 9106 for systems with limited memory
    real = real_password_hasher
    assert (real.time_cost, real.memory_cost, real.parallelism) == (3, 65536, 4)


def test_an_expired_session_stops_working(new_person: NewPerson, db: Session) -> None:
    person = new_person()
    db.execute(update(UserSession).values(expires_at=datetime.now(UTC) - timedelta(seconds=1)))
    db.commit()
    assert person.get("/me").status_code == 401


def test_signing_out_ends_the_session_even_if_the_cookie_was_copied(new_person: NewPerson) -> None:
    person = new_person()
    copied = person.client.cookies["peerloom_session"]
    person.post("/auth/sign-out")
    person.client.cookies.set("peerloom_session", copied)
    assert person.get("/me").status_code == 401


def test_signing_in_again_replaces_the_browsers_session(new_person: NewPerson, db: Session) -> None:
    person = new_person()
    old = person.client.cookies["peerloom_session"]
    assert sign_in(person, person.email) == 200
    person.client.cookies.clear()
    person.client.cookies.set("peerloom_session", old)
    assert person.get("/me").status_code == 401
    assert db.scalar(select(func.count()).select_from(UserSession)) == 1  # Old ones are cleared.


def test_signing_out_leaves_other_devices_signed_in(
    new_person: NewPerson, visitor: Visitor
) -> None:
    laptop = new_person()
    phone = visitor()
    sign_in(phone, laptop.email)
    laptop.post("/auth/sign-out")
    assert phone.get("/me").status_code == 200


def test_edit_own_account(new_person: NewPerson) -> None:
    person = new_person()
    changed = person.patch("/me", {"display_name": "Zoë", "time_zone": "Asia/Kolkata"}).json()
    assert (changed["display_name"], changed["time_zone"]) == ("Zoë", "Asia/Kolkata")
    assert person.get("/me").json()["user"] == changed


@pytest.mark.parametrize("field", ["email", "is_sample", "id", "password_hash"])
def test_other_account_fields_cannot_be_changed(new_person: NewPerson, field: str) -> None:
    assert new_person().patch("/me", {field: "x"}).status_code == 422


# --- Attempts are limited ---------------------------------------------------------------


def test_repeated_wrong_passwords_are_stopped(visitor: Visitor) -> None:
    visitor().post("/auth/register", JOIN)
    guesser = visitor()
    results = [sign_in(guesser, "asha@example.com", "wrong") for _ in range(11)]
    assert results == [401] * 10 + [429]
    assert sign_in(guesser, "asha@example.com") == 429  # Even the right password has to wait.


def test_a_success_clears_the_count(visitor: Visitor) -> None:
    visitor().post("/auth/register", JOIN)
    person = visitor()
    for _ in range(2):
        assert {sign_in(person, "asha@example.com", "wrong") for _ in range(9)} == {401}
        assert sign_in(person, "asha@example.com") == 200


@pytest.mark.parametrize(
    ("limit", "path", "body"),
    [
        ("register_address", "/auth/register", JOIN),
        ("sign_in_address", "/auth/sign-in", {"email": "a@example.com", "password": "x"}),
        ("sign_in_account", "/auth/sign-in", {"email": "a@example.com", "password": "x"}),
        ("demo_address", "/auth/demo", {}),
        ("invite_address", "/invites/accept", {"code": "AAAA"}),
    ],
)
def test_every_limit_applies(
    new_person: NewPerson, monkeypatch: pytest.MonkeyPatch, limit: str, path: str, body: object
) -> None:
    person = new_person()
    monkeypatch.setitem(LIMITS, limit, (1, timedelta(1)))
    first = person.post(path, body).status_code
    assert first in ({429} if limit == "register_address" else {401, 404})
    assert code_of(person.post(path, body)) == (429, "too_many_attempts")


def test_a_limit_ends_with_its_window(visitor: Visitor, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setitem(LIMITS, "demo_address", (1, timedelta(microseconds=1)))
    assert [visitor().post("/auth/demo", {}).status_code for _ in range(3)] == [404] * 3


# --- Requests from other sites ----------------------------------------------------------


def test_changes_need_the_anti_forgery_token(new_person: NewPerson) -> None:
    person, other = new_person(), new_person()
    for token in ("", "wrong", other.csrf, "é"):
        response = person.client.post(
            f"{API}/spaces", json={"name": "X"}, headers={"X-CSRF-Token": token.encode()}
        )
        assert code_of(response) == (403, "csrf_failed")
    assert person.client.post(f"{API}/spaces", json={"name": "X"}).status_code == 403
    assert person.get("/spaces").json()["items"] == []


@pytest.mark.parametrize("origin", ["https://evil.example", "null", "http://localhost:5173.evil"])
def test_other_sites_are_refused_even_at_sign_in(visitor: Visitor, origin: str) -> None:
    response = visitor().post("/auth/register", JOIN, headers={"Origin": origin})
    assert code_of(response) == (403, "origin_refused")


def test_our_own_site_is_allowed(visitor: Visitor) -> None:
    headers = {"Origin": "http://localhost:5173"}
    assert visitor().post("/auth/register", JOIN, headers=headers).status_code == 201


def test_the_cookie_is_protected(visitor: Visitor) -> None:
    cookie = visitor().post("/auth/register", JOIN).headers["set-cookie"]
    assert "HttpOnly" in cookie
    assert "SameSite=lax" in cookie


def test_production_cookie_and_hidden_docs(app: FastAPI) -> None:
    production = create_production_app()
    client = TestClient(production, base_url="https://peerloom.example")
    response = client.post(f"{API}/auth/register", json=JOIN)
    cookie = response.headers["set-cookie"]
    assert cookie.startswith("__Host-peerloom_session=")
    assert "Secure" in cookie
    assert "Path=/" in cookie
    assert client.get(f"{API}/me").status_code == 200
    assert client.get("/docs").status_code == 404
    assert client.get(f"{API}/openapi.json").status_code == 404
    production.state.engine.dispose()


def create_production_app() -> FastAPI:
    from app.main import create_app

    return create_app(
        make_settings(environment="production", allowed_origins=["https://peerloom.example"])
    )


# --- Password reset ---------------------------------------------------------------------


def test_reset_password_from_the_command_line(
    new_person: NewPerson,
    visitor: Visitor,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    person = new_person()
    monkeypatch.setattr(cli, "get_settings", make_settings)
    monkeypatch.setattr(cli.getpass, "getpass", lambda _: "a brand new password")
    assert cli.main(["reset-password", person.email.upper()]) == 0
    assert person.get("/me").status_code == 401
    assert sign_in(visitor(), person.email) == 401
    assert sign_in(visitor(), person.email, "a brand new password") == 200

    assert cli.main(["reset-password", "nobody@example.com"]) == 1
    monkeypatch.setattr(cli.getpass, "getpass", lambda _: "tiny-pw")
    assert cli.main(["reset-password", person.email]) == 1
    assert "tiny-pw" not in capsys.readouterr().err


def test_account_history(new_person: NewPerson, db: Session) -> None:
    person = new_person()
    person.patch("/me", {"display_name": "New"})
    person.patch("/me", {"display_name": "New"})  # Nothing changed, so nothing is recorded.
    assert sorted(db.scalars(select(Event.type))) == ["user.registered", "user.updated"]
