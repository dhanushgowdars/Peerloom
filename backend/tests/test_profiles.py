"""Criterion 1.5, except for the restart, which is in test_running_service.py."""

from typing import Any

import pytest
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import Availability, Event, Goal, MemberSkill
from tests.conftest import World, code_of, skill

TEACH_SQL = {"skill_id": skill("SQL"), "direction": "teach", "level": 2}
LEARN_FIGMA = {"skill_id": skill("Figma"), "direction": "learn", "level": 0, "target_level": 2}


def week(*slots: tuple[int, str, str], zone: str = "Asia/Kolkata") -> dict[str, Any]:
    return {
        "time_zone": zone,
        "slots": [{"weekday": d, "start": start, "end": end} for d, start, end in slots],
    }


# --- Skills -----------------------------------------------------------------------------


def test_add_edit_and_remove_a_skill(world: World) -> None:
    path = f"{world.space}/me/skills"
    added = world.member.post(path, LEARN_FIGMA)
    assert added.status_code == 201
    row = added.json()
    assert row["skill"]["name"] == "Figma"
    changed = world.member.patch(f"{path}/{row['id']}", {"level": 2, "target_level": 3}).json()
    assert (changed["level"], changed["target_level"]) == (2, 3)
    assert world.member.get(path).json()["items"] == [changed]
    assert world.member.delete(f"{path}/{row['id']}").status_code == 204
    assert world.member.get(path).json()["items"] == []


def test_stop_taking_requests(world: World) -> None:
    path = f"{world.space}/me/skills"
    row = world.member.post(path, TEACH_SQL).json()
    assert row["open_to_requests"] is True
    changed = world.member.patch(f"{path}/{row['id']}", {"open_to_requests": False}).json()
    assert changed["open_to_requests"] is False


def test_a_skill_is_added_once_in_each_direction(world: World) -> None:
    path = f"{world.space}/me/skills"
    assert world.member.post(path, TEACH_SQL).status_code == 201
    assert code_of(world.member.post(path, TEACH_SQL)) == (409, "skill_exists")
    both = {**TEACH_SQL, "direction": "learn", "target_level": 3}
    assert world.member.post(path, both).status_code == 201


@pytest.mark.parametrize(
    "body",
    [
        {**TEACH_SQL, "level": 0},
        {**TEACH_SQL, "target_level": 3},
        {**LEARN_FIGMA, "target_level": 0},
        {**LEARN_FIGMA, "target_level": None},
        {**LEARN_FIGMA, "level": 3, "target_level": 3},
        {**LEARN_FIGMA, "level": 4},
        {**LEARN_FIGMA, "direction": "watch"},
        {**LEARN_FIGMA, "skill_id": skill("no such skill")},
        {**LEARN_FIGMA, "membership_id": skill("SQL")},
    ],
)
def test_bad_skills_are_refused(world: World, body: dict[str, Any]) -> None:
    assert world.member.post(f"{world.space}/me/skills", body).status_code == 422
    assert world.member.get(f"{world.space}/me/skills").json()["items"] == []


def test_an_edit_cannot_break_the_level_rule(world: World) -> None:
    path = f"{world.space}/me/skills"
    row = world.member.post(path, LEARN_FIGMA).json()
    assert code_of(world.member.patch(f"{path}/{row['id']}", {"level": 2})) == (
        422,
        "invalid_level",
    )


def test_an_organiser_adds_a_skill_to_one_space(world: World) -> None:
    body = {"name": "Soldering", "area": "Making"}
    added = world.organiser.post(f"{world.space}/skills", body)
    assert added.status_code == 201
    assert added.json()["shared"] is False
    assert added.json() in world.member.get(f"{world.space}/skills").json()["items"]
    assert "Soldering" not in world.stranger.get(f"{world.other_space}/skills").text
    # The other space cannot use it, even with its identifier.
    borrowed = {**TEACH_SQL, "skill_id": added.json()["id"]}
    for path, value in (
        ("skills", borrowed),
        ("goals", {"text": "x", "skill_id": added.json()["id"]}),
    ):
        response = world.stranger.post(f"{world.other_space}/me/{path}", value)
        assert code_of(response) == (422, "unknown_skill")


@pytest.mark.parametrize("name", ["sql", " SQL ", "Soldering", "SOLDERING"])
def test_skill_names_do_not_repeat(world: World, name: str) -> None:
    world.organiser.post(f"{world.space}/skills", {"name": "Soldering", "area": "Making"})
    response = world.organiser.post(f"{world.space}/skills", {"name": name, "area": "Any"})
    assert code_of(response) == (409, "skill_exists")


def test_added_skills_are_limited(world: World, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("app.profiles.service.MAX_SPACE_SKILLS", 0)
    response = world.organiser.post(f"{world.space}/skills", {"name": "Welding", "area": "Making"})
    assert code_of(response) == (409, "too_many_skills")


def test_the_skill_list_has_pages(world: World) -> None:
    whole = world.member.get(f"{world.space}/skills").json()
    assert whole["next_cursor"] is None
    names: list[str] = []
    cursor = None
    while True:
        params = {"limit": 7, **({"cursor": cursor} if cursor else {})}
        page = world.member.get(f"{world.space}/skills", params=params).json()
        names += [s["name"] for s in page["items"]]
        if not (cursor := page["next_cursor"]):
            break
    assert names == [s["name"] for s in whole["items"]]


# --- Goals ------------------------------------------------------------------------------


def test_add_edit_and_remove_a_goal(world: World) -> None:
    path = f"{world.space}/me/goals"
    body = {"text": "Design my portfolio", "skill_id": skill("Figma"), "target_date": "2027-03-01"}
    goal = world.member.post(path, body).json()
    assert (goal["status"], goal["target_date"]) == ("active", "2027-03-01")

    def edit(**changes: Any) -> Any:
        return world.member.patch(f"{path}/{goal['id']}", changes).json()

    assert edit(status="achieved")["target_date"] == "2027-03-01"  # Left alone unless sent
    assert edit(target_date=None)["target_date"] is None
    assert edit(skill_id=skill("SQL"))["skill"]["name"] == "SQL"
    final = edit(text="Learn queries")
    assert world.member.get(path).json()["items"] == [final]
    assert world.member.delete(f"{path}/{goal['id']}").status_code == 204
    assert world.member.get(path).json()["items"] == []


@pytest.mark.parametrize(
    "change", [{"text": ""}, {"text": "x" * 281}, {"status": "failed"}, {"skill_id": skill("no")}]
)
def test_bad_goal_edits_are_refused(world: World, change: dict[str, str]) -> None:
    path = f"{world.space}/me/goals"
    goal = world.member.post(path, {"text": "Learn", "skill_id": skill("SQL")}).json()
    assert world.member.patch(f"{path}/{goal['id']}", change).status_code == 422
    assert world.member.get(path).json()["items"] == [goal]


def test_goals_are_limited(world: World, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("app.profiles.service.MAX_GOALS", 1)
    body = {"text": "Learn", "skill_id": skill("SQL")}
    assert world.member.post(f"{world.space}/me/goals", body).status_code == 201
    response = world.member.post(f"{world.space}/me/goals", body)
    assert code_of(response) == (409, "too_many_goals")


# --- Free time --------------------------------------------------------------------------


def test_replace_and_clear_the_week(world: World) -> None:
    path = f"{world.space}/me/availability"
    assert world.member.get(path).json() == week(zone="UTC")  # The account's own time zone
    first = week((0, "18:00", "20:00"), (0, "20:00", "24:00"), (6, "00:00", "01:30"))
    assert world.member.put(path, first).json() == first
    second = week((2, "09:15", "10:00"), zone="Europe/London")
    world.member.put(path, second)
    assert world.member.get(path).json() == second
    assert world.member.put(path, week()).json()["slots"] == []


@pytest.mark.parametrize(
    "body",
    [
        week((0, "18:00", "20:00"), (0, "19:59", "21:00")),
        week((0, "20:00", "18:00")),
        week((0, "18:00", "18:00")),
        week((7, "18:00", "19:00")),
        week((0, "18:60", "19:00")),
        week((0, "24:01", "24:02")),
        week((0, "6pm", "7pm")),
        week((0, "18:00", "19:00"), zone="IST"),
        week(*[(0, "18:00", "19:00")] * 71),
    ],
)
def test_a_bad_week_changes_nothing(world: World, body: dict[str, Any]) -> None:
    path = f"{world.space}/me/availability"
    good = week((1, "10:00", "11:00"))
    world.member.put(path, good)
    assert world.member.put(path, body).status_code == 422
    assert world.member.get(path).json() == good


# --- Privacy ----------------------------------------------------------------------------


def fill(world: World) -> None:
    space = f"{world.space}/me"
    world.member.post(f"{space}/skills", LEARN_FIGMA)
    world.member.post(f"{space}/skills", TEACH_SQL)
    world.member.post(f"{space}/goals", {"text": "Secret plan", "skill_id": skill("Figma")})
    world.member.put(f"{space}/availability", week((3, "17:45", "19:15")))


def test_others_see_skills_but_not_goals_or_free_time(world: World) -> None:
    fill(world)
    seen = world.organiser.get(f"{world.space}/members/{world.member.ids['membership']}")
    assert set(seen.json()) == {"id", "display_name", "portrait", "role", "skills", "about"}
    assert [(s["direction"], s["skill"]["name"]) for s in seen.json()["skills"]] == [
        ("teach", "SQL"),
        ("learn", "Figma"),
    ]
    everything = seen.text + world.organiser.get(f"{world.space}/members").text
    for private in ("Secret plan", "17:45", "1065", world.member.email, "weekly_limit"):
        assert private not in everything


def test_profiles_are_separate_in_each_space(world: World) -> None:
    fill(world)
    own = world.member.post("/spaces", {"name": "Mine"}).json()
    path = f"/spaces/{own['id']}/me"
    assert world.member.get(f"{path}/skills").json()["items"] == []
    assert world.member.get(f"{path}/goals").json()["items"] == []


@pytest.mark.parametrize("by", ["member", "organiser"])
def test_leaving_deletes_the_profile(world: World, db: Session, by: str) -> None:
    fill(world)
    path = f"{world.space}/members/{world.member.ids['membership']}"
    assert getattr(world, by).delete(path).status_code == 204
    for model in (MemberSkill, Goal, Availability):
        assert db.scalar(select(func.count()).select_from(model)) == 0


def test_history_holds_no_contents(world: World, db: Session) -> None:
    fill(world)
    types = set(db.scalars(select(Event.type)))
    assert {"member_skill.added", "goal.added", "availability.replaced"} <= types
    assert set(Event.__table__.columns.keys()) == {
        "id",
        "space_id",
        "actor_id",
        "type",
        "subject_id",
        "created_at",
    }


def test_the_preferred_kind_of_partner(world: World) -> None:
    path = f"{world.space}/me"
    assert world.member.get(path).json()["preferred_relationship"] is None
    limit = world.member.get(path).json()["weekly_limit"]
    changed = world.member.patch(path, {"preferred_relationship": "together"}).json()
    assert (changed["preferred_relationship"], changed["weekly_limit"]) == ("together", limit)
    changed = world.member.patch(path, {"weekly_limit": 5}).json()
    assert (changed["preferred_relationship"], changed["weekly_limit"]) == ("together", 5)
    changed = world.member.patch(path, {"preferred_relationship": None}).json()
    assert changed["preferred_relationship"] is None
    for bad in ({"preferred_relationship": "friend"}, {"weekly_limit": None}, {"weekly_limit": 0}):
        assert world.member.patch(path, bad).status_code == 422


def test_the_skills_of_everyone_come_at_once_without_levels(world: World) -> None:
    space = world.space
    skill = world.member.get(space + "/skills").json()["items"][0]
    body = {"skill_id": skill["id"], "direction": "teach", "level": 2}
    assert world.member.post(space + "/me/skills", body).status_code == 201
    items = world.organiser.get(space + "/member-skills").json()["items"]
    mine = next(one for one in items if one["id"] == world.member.ids["membership"])
    assert mine["skills"] == [{"skill": skill, "direction": "teach"}]
    assert code_of(world.stranger.get(space + "/member-skills")) == (404, "not_found")
