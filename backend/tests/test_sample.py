"""Criteria 1.7 and 1.8: the sample space and demo sign-in."""

import hashlib
import json
from collections.abc import Callable, Iterator
from datetime import timedelta

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from pydantic import ValidationError
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import cli
from app.main import create_app
from app.models import (
    Availability,
    Booking,
    Goal,
    IdempotentResult,
    LearningSession,
    Membership,
    MemberSkill,
    Seat,
    SessionRequest,
    Skill,
    SkillLink,
    Space,
    User,
)
from app.settings import Settings
from seeds import sample
from tests.conftest import Clock, NewPerson, Person, World, code_of, invite, make_settings, skill

# Changes only when the sample data is changed on purpose.
FINGERPRINT = "0ce106bf6885cf8bb206ab16c55b80f15d6d5d12a81fc92229e37a3417307e33"

LATER = {
    "deleted_at", "suspended_at", "portrait", "sandbox_id", "kind", "preferred_relationship",
    "on_leaderboard", "study_together", "shown_name",
}  # fmt: skip


def snapshot(db: Session) -> str:
    """Every stored value in the sample space, in a fixed order."""
    db.rollback()
    rows = []
    for model in (Space, User, Membership, MemberSkill, Goal, Availability):
        table = model.__table__
        for row in db.execute(select(table).order_by(table.c.id)):
            # Added later, and always empty for the shared sample
            values = {name: value for name, value in row._mapping.items() if name not in LATER}
            rows.append([table.name, *(str(value) for value in values.values())])
    return hashlib.sha256(json.dumps(rows).encode()).hexdigest()


@pytest.fixture
def loaded(app: FastAPI) -> None:
    with app.state.session_factory.begin() as session:
        sample.load_sample(session)


@pytest.fixture
def demo_app(app: FastAPI) -> Iterator[FastAPI]:
    demo = create_app(make_settings(demo_mode=True))
    yield demo
    demo.state.engine.dispose()


@pytest.fixture
def enter(demo_app: FastAPI, loaded: None) -> Callable[[str], Person]:
    def sign_in(role: str) -> Person:
        person = Person(TestClient(demo_app))
        response = person.post("/auth/demo", {"role": role})
        assert response.status_code == 200, response.text
        person.csrf = response.json()["csrf_token"]
        return person

    return sign_in


# --- The data (1.7) ---------------------------------------------------------------------


def test_it_is_the_same_on_every_load(db: Session, loaded: None, app: FastAPI) -> None:
    first = snapshot(db)
    with app.state.session_factory.begin() as session:
        assert sample.load_sample(session) == 64
    assert snapshot(db) == first == FINGERPRINT


def test_a_reload_undoes_changes_and_keeps_real_data(
    world: World, enter: Callable[[str], Person], app: FastAPI, db: Session
) -> None:
    organiser = enter("organiser")
    space = "/spaces/" + organiser.get("/spaces").json()["items"][0]["id"]
    organiser.patch(space, {"name": "Changed"})
    code = invite(organiser, space)["code"]
    assert world.member.post("/invites/accept", {"code": code}).status_code == 200

    with app.state.session_factory.begin() as session:
        sample.load_sample(session)
    assert db.scalar(select(Space.name).where(Space.is_sample)) == sample.SPACE_NAME
    assert organiser.get("/me").status_code == 401
    names = [s["name"] for s in world.member.get("/spaces").json()["items"]]
    assert names == ["Robotics"]


def count(db: Session, name: str, direction: str) -> int:
    query = select(func.count()).select_from(MemberSkill).join(Skill)
    query = query.where(Skill.name == name, MemberSkill.direction == direction)
    return db.scalar(query) or 0


def related(db: Session, name: str) -> list[str]:
    a, b = SkillLink.skill_a_id, SkillLink.skill_b_id
    me = skill(name)
    query = select(Skill.name).join(
        SkillLink, ((Skill.id == a) & (b == me)) | ((Skill.id == b) & (a == me))
    )
    return list(db.scalars(query))


def test_a_skill_with_no_teacher(db: Session, loaded: None) -> None:
    assert count(db, sample.NO_TEACHER, "learn") >= 3
    assert count(db, sample.NO_TEACHER, "teach") == 0
    assert related(db, sample.NO_TEACHER) == []


def test_a_related_skill(db: Session, loaded: None) -> None:
    assert count(db, sample.RELATED_ONLY, "learn") >= 3
    assert count(db, sample.RELATED_ONLY, "teach") == 0
    assert related(db, sample.RELATED_ONLY) == [sample.RELATED_TEACHER_SKILL]
    assert count(db, sample.RELATED_TEACHER_SKILL, "teach") >= 1


def test_an_overloaded_helper(db: Session, loaded: None) -> None:
    query = select(Membership).join(MemberSkill).join(Skill)
    query = query.where(Skill.name == sample.POPULAR, MemberSkill.direction == "teach")
    helper = db.scalars(query).one()
    assert count(db, sample.POPULAR, "learn") >= 10 * helper.weekly_limit


def test_a_swap(db: Session, loaded: None) -> None:
    def rows(name: str) -> dict[tuple[str, str], int]:
        query = select(MemberSkill.direction, Skill.name, MemberSkill.level).join(Skill)
        query = query.join(Membership).join(User).where(User.display_name == name)
        return {
            (direction, skill_name): level for direction, skill_name, level in db.execute(query)
        }

    asha, ben = rows("Asha"), rows("Ben")
    assert ben["teach", "Figma"] > asha["learn", "Figma"]
    assert asha["teach", "SQL"] > ben["learn", "SQL"]


# --- Demo sign-in (1.8) -----------------------------------------------------------------


def test_demo_sign_in_needs_demo_mode(visitor: Callable[[], Person], loaded: None) -> None:
    assert code_of(visitor().post("/auth/demo", {})) == (404, "not_found")


@pytest.mark.parametrize("role", ["member", "organiser"])
def test_enter_the_sample_space(enter: Callable[[str], Person], role: str) -> None:
    person = enter(role)
    (space,) = person.get("/spaces").json()["items"]
    assert (space["my_role"], space["is_sample"]) == (role, True)


def test_demo_without_sample_data(demo_app: FastAPI) -> None:
    response = Person(TestClient(demo_app)).post("/auth/demo", {})
    assert code_of(response) == (503, "sample_not_loaded")


def test_sample_accounts_have_no_password(visitor: Callable[[], Person], loaded: None) -> None:
    body = {"email": "00.asha@sample.invalid", "password": "anything at all"}
    assert visitor().post("/auth/sign-in", body).status_code == 401


def test_sample_accounts_stay_in_the_sample_space(
    enter: Callable[[str], Person], new_person: NewPerson
) -> None:
    person = enter("member")
    assert code_of(person.post("/spaces", {"name": "X"})) == (403, "sample_account")
    assert code_of(person.patch("/me", {"display_name": "X"})) == (403, "sample_account")
    owner = new_person()
    space = owner.post("/spaces", {"name": "Real"}).json()
    code = invite(owner, f"/spaces/{space['id']}")["code"]
    assert code_of(person.post("/invites/accept", {"code": code})) == (403, "sample_account")


PRODUCTION = {
    "environment": "production",
    "database_url": "postgresql+psycopg://app:secret@db.internal/app",
    "allowed_origins": ["https://peerloom.example"],
}


def test_safe_production_settings_are_accepted() -> None:
    assert Settings(_env_file=None, **PRODUCTION).is_production


@pytest.mark.parametrize(
    ("change", "reason"),
    [
        ({"demo_mode": True}, "Demo mode"),
        ({"database_url": "postgresql+psycopg://peerloom:peerloom@localhost:5432/peerloom"}, "URL"),
        ({"allowed_origins": ["http://peerloom.example"]}, "https"),
        ({"allowed_origins": []}, "https"),
    ],
)
def test_unsafe_production_settings_are_refused(change: dict[str, object], reason: str) -> None:
    with pytest.raises(ValidationError, match=reason):
        Settings(_env_file=None, **{**PRODUCTION, **change})


def test_the_sample_is_not_loaded_in_production(
    monkeypatch: pytest.MonkeyPatch, db: Session
) -> None:
    production = Settings(_env_file=None, **PRODUCTION)
    monkeypatch.setattr(cli, "get_settings", lambda: production)
    assert cli.main(["sample"]) == 1


def test_set_up_from_the_command_line(
    monkeypatch: pytest.MonkeyPatch, db: Session, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.setattr(cli, "get_settings", make_settings)
    for _ in range(2):  # Safe to repeat
        assert cli.main(["setup"]) == 0
        assert cli.main(["sample"]) == 0
    assert "64 invented members" in capsys.readouterr().out
    assert db.scalar(select(func.count()).select_from(User)) == 64


def test_sessions_in_the_sample_space_go_with_it(
    enter: Callable[[str], Person], app: FastAPI, db: Session, clock: Clock
) -> None:
    """Booking works between the two sample accounts, and a reload clears it."""
    organiser, member = enter("organiser"), enter("member")
    [here] = organiser.get("/spaces").json()["items"]
    space = f"/spaces/{here['id']}"
    organiser.ids[space] = here["my_membership_id"]
    member.ids[space] = member.get("/spaces").json()["items"][0]["my_membership_id"]
    [offer, *_] = [
        row
        for row in organiser.get(f"{space}/me/skills").json()["items"]
        if row["direction"] == "teach"
    ]
    body = {
        "to": organiser.ids[space],
        "skill_id": offer["skill"]["id"],
        "starts_at": (clock.time + timedelta(days=2)).isoformat(),
    }
    asked = member.post(f"{space}/requests", body)
    assert asked.status_code == 201, asked.text
    made = organiser.post(f"{space}/requests/{asked.json()['id']}/accept")
    assert made.status_code == 201, made.text
    with app.state.session_factory.begin() as session:
        sample.load_sample(session)
    for table in (SessionRequest, LearningSession, Seat, Booking, IdempotentResult):
        assert db.scalar(select(func.count()).select_from(table)) == 0
