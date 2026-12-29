"""Tests use a real PostgreSQL database, which is emptied before each test."""

import os
import uuid
from collections.abc import Callable, Iterator
from dataclasses import dataclass, field
from datetime import UTC, datetime
from itertools import count
from typing import Any

import psycopg
import pytest
from alembic import command
from argon2 import PasswordHasher
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import Engine, make_url, text
from sqlalchemy.orm import Session

from app import security
from app.cli import alembic_config
from app.main import create_app
from app.models import Base
from app.settings import Settings
from seeds.skills import load_skills, skill_id

API = "/api/v1"
PASSWORD = "correct horse battery"
TEST_DATABASE_URL = os.environ.get(
    "PEERLOOM_TEST_DATABASE_URL",
    "postgresql+psycopg://peerloom:peerloom@localhost:5432/peerloom_test",
)


def create_database(url: str) -> None:
    """Create an empty test database, replacing one left by an earlier run."""
    parsed = make_url(url)
    name = parsed.database or ""
    if not name.endswith("_test"):
        raise RuntimeError("Tests erase their database, so its name must end with _test")
    server = parsed.set(drivername="postgresql", database="postgres")
    with psycopg.connect(server.render_as_string(hide_password=False), autocommit=True) as conn:
        conn.execute(f'DROP DATABASE IF EXISTS "{name}" WITH (FORCE)')
        conn.execute(f'CREATE DATABASE "{name}"')


def make_settings(**changes: Any) -> Settings:
    values: dict[str, Any] = {
        "database_url": TEST_DATABASE_URL,
        "demo_mode": False,
        "youtube_api_key": None,
    }
    return Settings(_env_file=None, **{**values, **changes})


@pytest.fixture(scope="session", autouse=True)
def real_password_hasher() -> Iterator[PasswordHasher]:
    """Real password hashing is slow on purpose. One test checks the real settings."""
    real = security._hasher
    security._hasher = PasswordHasher(time_cost=1, memory_cost=64, parallelism=1)
    yield real
    security._hasher = real


@pytest.fixture(scope="session")
def _app() -> Iterator[FastAPI]:
    create_database(TEST_DATABASE_URL)
    command.upgrade(alembic_config(TEST_DATABASE_URL), "head")
    app = create_app(make_settings())
    yield app
    app.state.engine.dispose()


@pytest.fixture
def app(_app: FastAPI) -> FastAPI:
    tables = ", ".join(table.name for table in Base.metadata.sorted_tables)
    with _app.state.session_factory.begin() as session:
        session.execute(text(f"TRUNCATE {tables}"))
        load_skills(session)
    return _app


@pytest.fixture
def engine(app: FastAPI) -> Engine:
    engine: Engine = app.state.engine
    return engine


class Clock:
    """A clock that only moves when a test moves it. It starts on a Monday morning."""

    def __init__(self) -> None:
        self.time = datetime(2027, 1, 11, 9, 0, tzinfo=UTC)

    def __call__(self) -> datetime:
        return self.time


@pytest.fixture
def clock(monkeypatch: pytest.MonkeyPatch) -> Clock:
    """Set the time, and move it by changing `clock.time`."""
    fixed = Clock()
    monkeypatch.setattr("app.clock.now", fixed)
    return fixed


@pytest.fixture
def db(app: FastAPI) -> Iterator[Session]:
    """A session for looking at, or attacking, the stored rows directly."""
    with app.state.session_factory() as session:
        yield session


@dataclass
class Person:
    """Someone using the API through their own browser."""

    client: TestClient
    csrf: str = ""
    email: str = ""
    ids: dict[str, str] = field(default_factory=dict)

    def call(self, method: str, path: str, json: Any = None, **kwargs: Any) -> Any:
        headers = {"X-CSRF-Token": self.csrf, **kwargs.pop("headers", {})}
        if method == "POST":
            headers.setdefault("Idempotency-Key", str(uuid.uuid4()))
        return self.client.request(method, API + path, json=json, headers=headers, **kwargs)

    def get(self, path: str, **kwargs: Any) -> Any:
        return self.call("GET", path, **kwargs)

    def post(self, path: str, json: Any = None, **kwargs: Any) -> Any:
        return self.call("POST", path, json, **kwargs)

    def patch(self, path: str, json: Any = None) -> Any:
        return self.call("PATCH", path, json)

    def put(self, path: str, json: Any = None) -> Any:
        return self.call("PUT", path, json)

    def delete(self, path: str) -> Any:
        return self.call("DELETE", path)


NewPerson = Callable[..., Person]


@pytest.fixture
def visitor(app: FastAPI) -> Callable[[], Person]:
    return lambda: Person(TestClient(app, raise_server_exceptions=False))


@pytest.fixture
def new_person(visitor: Callable[[], Person]) -> NewPerson:
    numbers = count()

    def make(name: str = "Person") -> Person:
        person = visitor()
        person.email = f"{name.lower()}{next(numbers)}@example.com"
        response = person.post(
            "/auth/register",
            {"display_name": name, "email": person.email, "password": PASSWORD},
        )
        assert response.status_code == 201, response.text
        person.csrf = response.json()["csrf_token"]
        return person

    return make


@dataclass
class World:
    """One space with an organiser and a member, and a stranger who organises another."""

    organiser: Person
    member: Person
    stranger: Person
    space: str  # The path of the space
    other_space: str


@pytest.fixture
def world(new_person: NewPerson) -> World:
    organiser, member, stranger = new_person("Olu"), new_person("Mina"), new_person("Sol")
    space = organiser.post("/spaces", {"name": "Robotics"}).json()
    other = stranger.post("/spaces", {"name": "Chess"}).json()
    path = f"/spaces/{space['id']}"
    organiser.ids["membership"] = organiser.ids[path] = space["my_membership_id"]
    stranger.ids["membership"] = other["my_membership_id"]
    stranger.ids[f"/spaces/{other['id']}"] = other["my_membership_id"]
    member.ids["membership"] = join(organiser, member, path)
    return World(organiser, member, stranger, path, f"/spaces/{other['id']}")


def invite(organiser: Person, space: str, **options: Any) -> Any:
    response = organiser.post(f"{space}/invites", options)
    assert response.status_code == 201, response.text
    return response.json()


def join(organiser: Person, person: Person, space: str) -> str:
    code = invite(organiser, space)["code"]
    response = person.post("/invites/accept", {"code": code})
    assert response.status_code == 200, response.text
    person.ids[space] = str(response.json()["my_membership_id"])
    return person.ids[space]


def crowd(world: World, new_person: NewPerson, *names: str) -> list[Person]:
    """More members of the first space."""
    people = [new_person(name) for name in names]
    code = invite(world.organiser, world.space, max_uses=max(len(names), 1))["code"]
    for person in people:
        made = person.post("/invites/accept", {"code": code}).json()
        person.ids[world.space] = made["my_membership_id"]
    return people


def skill(name: str) -> str:
    return str(skill_id(name))


def code_of(response: Any) -> tuple[int, str]:
    return response.status_code, response.json()["code"]
