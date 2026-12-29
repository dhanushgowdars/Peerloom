"""Failures say little to the caller, and put nothing private in the logs."""

import ast
import logging
import sys
from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session

from app import models
from app.main import create_app
from tests.conftest import API, NewPerson, World, code_of, make_settings, skill

APP = Path(__file__).parents[1] / "app"


def test_unknown_addresses_use_the_same_format(app: FastAPI) -> None:
    response = TestClient(app).get(f"{API}/nothing")
    assert code_of(response) == (404, "not_found")
    assert response.headers["content-type"] == "application/problem+json"


def test_answers_are_not_cached(app: FastAPI) -> None:
    response = TestClient(app).get(f"{API}/health")
    assert response.json() == {"status": "ok"}
    assert response.headers["cache-control"] == "no-store"
    assert response.headers["x-content-type-options"] == "nosniff"


def test_a_database_that_is_down() -> None:
    down = create_app(make_settings(database_url="postgresql+psycopg://x:y@127.0.0.1:1/x"))
    response = TestClient(down).get(f"{API}/health")
    assert code_of(response) == (503, "unavailable")
    down.state.engine.dispose()


def test_an_unexpected_database_error_logs_no_contents(
    world: World, monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    # With the friendly check gone, PostgreSQL refuses the row and quotes it in its message.
    monkeypatch.setattr("app.profiles.service._check_levels", lambda *_: None)
    body = {"skill_id": skill("SQL"), "direction": "teach", "level": 0}
    with caplog.at_level(logging.DEBUG):
        response = world.member.post(f"{world.space}/me/skills", body)
    assert code_of(response) == (500, "internal_error")
    assert "ck_member_skills_levels" in caplog.text
    assert "Failing row" not in caplog.text
    assert skill("SQL") not in caplog.text


def test_a_failed_save_is_not_reported_as_saved(new_person: NewPerson, db: Session) -> None:
    """The commit happens before the answer, so a commit that fails cannot look like success."""
    person = new_person()

    db.execute(
        text(
            "CREATE FUNCTION fail_late() RETURNS trigger LANGUAGE plpgsql AS"
            " $$ BEGIN RAISE EXCEPTION 'late'; END $$"
        )
    )
    db.execute(
        text(
            "CREATE CONSTRAINT TRIGGER fail_late AFTER INSERT ON spaces"
            " DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION fail_late()"
        )
    )
    db.commit()
    try:
        assert person.post("/spaces", {"name": "X"}).status_code == 500
    finally:
        db.execute(text("DROP FUNCTION fail_late CASCADE"))
        db.commit()
    assert person.get("/spaces").json()["items"] == []


@pytest.mark.parametrize("state", ["40001", "40P01"])
def test_a_clash_asks_the_caller_to_try_again(
    world: World, monkeypatch: pytest.MonkeyPatch, state: str
) -> None:
    class Clash(Exception):
        sqlstate = state

    def clash(*_: object, **__: object) -> None:
        raise OperationalError("SELECT", {}, Clash())

    monkeypatch.setattr("app.accounts.service.lock_space", clash)
    path = f"{world.space}/members/{world.member.ids['membership']}"
    assert code_of(world.organiser.delete(path)) == (409, "try_again")


def test_other_constraint_errors_are_not_mistaken_for_friendly_ones(
    app: FastAPI, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr("app.security.hash_password", lambda _: "\x00")
    body = {"display_name": "A", "email": "a@example.com", "password": "long enough here"}
    client = TestClient(app, raise_server_exceptions=False)
    assert client.post(f"{API}/auth/register", json=body).status_code in {500, 503}


def test_modules_do_not_use_each_others_tables() -> None:
    """Architecture rule 1. Any module may name a Membership, Skill or Direction, for its type."""
    # `guests` copies whole rows of every table, and `app/erasure.py` deletes them.
    modules = (
        "accounts", "profiles", "events", "discovery", "organiser", "sessions",
        "about", "network", "resources", "activity",
    )  # fmt: skip
    for module in modules:
        for file in (APP / module).glob("*.py"):
            for node in ast.walk(ast.parse(file.read_text("utf-8"))):
                if not isinstance(node, ast.ImportFrom) or not node.module:
                    continue
                owner = node.module.removeprefix("app.")
                if owner.endswith(".models") and not owner.startswith(module):
                    for name in node.names:
                        assert name.name in {"Membership", "Skill", "Direction"}, (
                            f"{file}: {name.name}"
                        )


def test_every_table_is_registered() -> None:
    assert len(models.Base.metadata.tables) == 36


def test_the_engine_knows_nothing_about_the_web_or_the_database() -> None:
    """Architecture rule 2."""
    for file in (APP.parent / "engine").glob("*.py"):
        for node in ast.walk(ast.parse(file.read_text("utf-8"))):
            names = [a.name for a in node.names] if isinstance(node, ast.Import) else []
            names += [node.module or ""] if isinstance(node, ast.ImportFrom) else []
            for name in names:
                top = name.split(".")[0]
                assert top == "engine" or top in sys.stdlib_module_names, f"{file}: {name}"
