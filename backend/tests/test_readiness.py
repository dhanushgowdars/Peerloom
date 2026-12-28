"""The check that is run before a deployment, and an upgrade that keeps existing data."""

import uuid
from pathlib import Path

import pytest
from alembic import command
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, make_url, text

from app import cli
from app.cli import alembic_config
from app.main import create_app
from app.settings import Settings
from tests.conftest import API, TEST_DATABASE_URL, create_database, make_settings

OTHER_URL = (
    make_url(TEST_DATABASE_URL)
    .set(database=f"upgrade_{make_url(TEST_DATABASE_URL).database}")
    .render_as_string(hide_password=False)
)


def report(settings: Settings) -> tuple[bool, dict[str, str]]:
    ready, printed = cli.check(settings)
    lines = [line for line in printed.splitlines() if line.startswith("[")]
    return ready, {line.split("] ")[1][:26]: line[1:].split("]")[0] for line in lines}


def test_the_check_before_a_deployment(app: FastAPI) -> None:
    ready, found = report(make_settings())
    assert ready  # Nothing here stops local use.
    assert found["PostgreSQL is 15 or later"] == "ok"
    assert found["The tables are up to date."] == "ok"

    # PostgreSQL's usual settings are refused for production: its log would quote rows.
    settings = make_settings(environment="production", allowed_origins=["https://p.example"])
    ready, found = report(settings)
    assert not ready
    assert found["PostgreSQL keeps the conte"] == "PROBLEM"


def test_the_check_finds_tables_that_are_out_of_date() -> None:
    create_database(OTHER_URL)
    settings = make_settings(database_url=OTHER_URL)
    ready, found = report(settings)
    assert (ready, found["The tables are up to date."]) == (False, "PROBLEM")
    command.upgrade(alembic_config(OTHER_URL), "0003")
    assert report(settings)[1]["The tables are up to date."] == "PROBLEM"
    command.upgrade(alembic_config(OTHER_URL), "head")
    assert report(settings)[1]["The tables are up to date."] == "ok"


def test_the_check_reports_a_database_that_cannot_be_reached(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    url = "postgresql+psycopg://someone:secret-word@127.0.0.1:1/none"
    monkeypatch.setattr(cli, "get_settings", lambda: make_settings(database_url=url))
    assert cli.main(["check"]) == 1
    printed = capsys.readouterr()
    assert printed.err == "The database cannot be reached.\n"


def test_an_upgrade_keeps_what_was_there() -> None:
    """From the tables of Phase 3, with a person in them, to the present ones and back."""
    create_database(OTHER_URL)
    config = alembic_config(OTHER_URL)
    command.upgrade(config, "0003")
    engine = create_engine(OTHER_URL)
    person = uuid.uuid4()
    with engine.begin() as connection:
        connection.execute(
            text(
                "INSERT INTO users (id, display_name, email, time_zone)"
                " VALUES (:id, 'Asha', 'asha@example.com', 'Asia/Kolkata')"
            ),
            {"id": person},
        )
    query = text("SELECT id, display_name, email, time_zone, is_sample, created_at FROM users")
    with engine.connect() as connection:
        before = connection.execute(query).all()
    for step in ("head", "0003", "head"):
        if step == "0003":
            command.downgrade(config, step)
        else:
            command.upgrade(config, step)
        with engine.connect() as connection:
            assert connection.execute(query).all() == before
    engine.dispose()


def test_the_server_can_send_the_interface(tmp_path: Path, app: FastAPI) -> None:
    folder = tmp_path
    (folder / "index.html").write_text("<!doctype html><title>Peerloom</title>")
    site = create_app(make_settings(web_dir=folder))
    client = TestClient(site)
    page = client.get("/")
    assert "Peerloom" in page.text
    assert "script-src" not in page.headers["content-security-policy"]
    assert page.headers["content-security-policy"].startswith("default-src 'self'")
    assert client.get("/../pyproject.toml").status_code == 404
    missing = client.get(f"{API}/nowhere")
    assert (missing.status_code, missing.json()["code"]) == (404, "not_found")
    site.state.engine.dispose()
