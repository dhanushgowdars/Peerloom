"""Criteria 1.3 and 1.4: who can do what, in their own space and in someone else's."""

import re
import uuid
from collections.abc import Callable
from pathlib import Path
from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.routing import APIRoute

from app.permissions import PERMISSIONS, Action
from tests.conftest import Person, World, code_of, invite, skill

SPECIFICATION = Path(__file__).parents[2] / "docs" / "PRODUCT_SPECIFICATION.md"
MISSING = str(uuid.UUID(int=0))
WEEK = {"time_zone": "UTC", "slots": []}

# Every space route: its action, a valid body, and the kind of thing its path names.
# A route missing from this table fails the build.
ROUTES: dict[tuple[str, str], tuple[Action, Any, str]] = {
    ("GET", ""): (Action.VIEW_SPACE, None, ""),
    ("PATCH", ""): (Action.MANAGE_SPACE, {"name": "New"}, ""),
    ("GET", "/members"): (Action.VIEW_SPACE, None, ""),
    ("GET", "/members/{membership_id}"): (Action.VIEW_SPACE, None, "membership"),
    ("PATCH", "/members/{membership_id}"): (
        Action.MANAGE_MEMBERS,
        {"role": "member"},
        "membership",
    ),
    ("DELETE", "/members/{membership_id}"): (Action.LEAVE_SPACE, None, "membership"),
    ("GET", "/invites"): (Action.MANAGE_INVITES, None, ""),
    ("POST", "/invites"): (Action.MANAGE_INVITES, {}, ""),
    ("DELETE", "/invites/{invite_id}"): (Action.MANAGE_INVITES, None, "invite"),
    ("GET", "/skills"): (Action.VIEW_SPACE, None, ""),
    ("POST", "/skills"): (Action.ADD_SKILL, {"name": "Welding", "area": "Making"}, ""),
    ("GET", "/me"): (Action.EDIT_OWN_PROFILE, None, ""),
    ("PATCH", "/me"): (Action.EDIT_OWN_PROFILE, {"weekly_limit": 4}, ""),
    ("GET", "/me/skills"): (Action.EDIT_OWN_PROFILE, None, ""),
    ("POST", "/me/skills"): (
        Action.EDIT_OWN_PROFILE,
        {"skill_id": skill("Git"), "direction": "teach", "level": 1},
        "",
    ),
    ("PATCH", "/me/skills/{id}"): (Action.EDIT_OWN_PROFILE, {"level": 1}, "skill"),
    ("DELETE", "/me/skills/{id}"): (Action.EDIT_OWN_PROFILE, None, "skill"),
    ("GET", "/me/goals"): (Action.EDIT_OWN_PROFILE, None, ""),
    ("POST", "/me/goals"): (
        Action.EDIT_OWN_PROFILE,
        {"text": "Learn", "skill_id": skill("Git")},
        "",
    ),
    ("PATCH", "/me/goals/{id}"): (Action.EDIT_OWN_PROFILE, {"text": "Other"}, "goal"),
    ("DELETE", "/me/goals/{id}"): (Action.EDIT_OWN_PROFILE, None, "goal"),
    ("GET", "/me/availability"): (Action.EDIT_OWN_PROFILE, None, ""),
    ("PUT", "/me/availability"): (Action.EDIT_OWN_PROFILE, WEEK, ""),
    ("GET", "/suggestions"): (Action.VIEW_SHARED_TIME, None, ""),
    ("GET", "/graph"): (Action.VIEW_SPACE, None, ""),
    ("GET", "/graph/path?to={membership_id}"): (Action.VIEW_SPACE, None, "membership"),
    ("POST", "/graph/what-if"): (
        Action.VIEW_SPACE,
        {"skill_id": skill("Git"), "level": 2},
        "",
    ),
    ("GET", "/organiser/gaps"): (Action.VIEW_GAPS, None, ""),
}
SPACE = "/api/v1/spaces/{space_id}"
CASES = [pytest.param(m, p, *case, id=f"{m} {p or '/'}") for (m, p), case in ROUTES.items()]


def own(person: Person, organiser: Person, space: str) -> dict[str, str]:
    """Things in a space that belong to one person, for use in paths."""
    row = {"skill_id": skill("SQL"), "direction": "teach", "level": 2}
    goal = {"text": "Private goal", "skill_id": skill("SQL")}
    return {
        "": "",
        "membership": person.ids["membership"],
        "skill": person.post(f"{space}/me/skills", row).json()["id"],
        "goal": person.post(f"{space}/me/goals", goal).json()["id"],
        "invite": invite(organiser, space)["id"],
    }


def fill_in(path: str, id_: str) -> str:
    return re.sub(r"\{\w+\}", id_, path)


# --- Someone outside the space (1.3) ----------------------------------------------------


def test_no_space_route_is_left_out(app: FastAPI) -> None:
    documented = {
        (method.upper(), path.removeprefix(SPACE))
        for path, methods in app.openapi()["paths"].items()
        if "{space_id}" in path
        for method in methods
    }
    assert documented == {(method, path.split("?")[0]) for method, path in ROUTES}


def test_no_route_is_hidden_from_that_check(app: FastAPI) -> None:
    pending: list[Any] = list(app.routes)
    while pending:
        route = pending.pop()
        pending += getattr(route, "routes", [])
        if isinstance(route, APIRoute):
            assert route.include_in_schema, route.path


@pytest.mark.parametrize(("method", "path", "action", "body", "kind"), CASES)
def test_outsiders_are_told_nothing(
    world: World,
    visitor: Callable[[], Person],
    method: str,
    path: str,
    action: Action,
    body: Any,
    kind: str,
) -> None:
    real = world.space + fill_in(path, own(world.member, world.organiser, world.space)[kind])
    imaginary = f"/spaces/{MISSING}" + fill_in(path, MISSING)

    response = world.stranger.call(method, real, body)
    assert code_of(response) == (404, "not_found")
    assert response.json() == world.stranger.call(method, imaginary, body).json()
    # An invalid body must not reveal more than a valid one.
    assert world.stranger.call(method, real, {"bad": 1}).json() == response.json()
    assert visitor().call(method, real, body).status_code == 401


@pytest.mark.parametrize(("method", "path", "action", "body", "kind"), CASES)
def test_former_members_are_outsiders(
    world: World, method: str, path: str, action: Action, body: Any, kind: str
) -> None:
    things = own(world.member, world.organiser, world.space)
    membership = world.member.ids["membership"]
    assert world.organiser.delete(f"{world.space}/members/{membership}").status_code == 204
    response = world.member.call(method, world.space + fill_in(path, things[kind]), body)
    assert code_of(response) == (404, "not_found")


@pytest.mark.parametrize(
    ("method", "path", "action", "body", "kind"), [c for c in CASES if c.values[4]]
)
def test_things_from_another_space_do_not_exist_here(
    world: World, method: str, path: str, action: Action, body: Any, kind: str
) -> None:
    """An organiser cannot reach another space's things through their own space's address."""
    theirs = own(world.member, world.organiser, world.space)[kind]
    response = world.stranger.call(method, world.other_space + fill_in(path, theirs), body)
    assert code_of(response) == (404, "not_found")


# --- Members and organisers (1.4) -------------------------------------------------------


@pytest.mark.parametrize("role", ["member", "organiser"])
@pytest.mark.parametrize(("method", "path", "action", "body", "kind"), CASES)
def test_each_role_can_do_exactly_what_the_table_says(
    world: World, method: str, path: str, action: Action, body: Any, kind: str, role: str
) -> None:
    person: Person = getattr(world, role)
    things = own(person, world.organiser, world.space)
    if role == "organiser" and kind == "membership":
        things[kind] = world.member.ids["membership"]
    response = person.call(method, world.space + fill_in(path, things[kind]), body)
    if action in PERMISSIONS[role]:  # type: ignore[index]
        assert response.status_code in {200, 201, 204}, response.text
    else:
        assert code_of(response) == (403, "not_allowed")


def test_a_member_cannot_remove_someone_else(world: World) -> None:
    path = f"{world.space}/members/{world.organiser.ids['membership']}"
    assert code_of(world.member.delete(path)) == (403, "not_allowed")
    assert world.organiser.get(world.space).status_code == 200


@pytest.mark.parametrize("role", ["member", "organiser"])
@pytest.mark.parametrize(
    ("method", "path", "action", "body", "kind"),
    [c for c in CASES if c.values[4] in {"skill", "goal"}],
)
def test_nobody_can_edit_another_persons_profile(
    world: World, method: str, path: str, action: Action, body: Any, kind: str, role: str
) -> None:
    owner = world.organiser if role == "member" else world.member
    other = world.member if role == "member" else world.organiser
    theirs = own(owner, world.organiser, world.space)[kind]
    response = other.call(method, world.space + fill_in(path, theirs), body)
    assert code_of(response) == (404, "not_found")
    assert theirs in owner.get(f"{world.space}/me/{kind}s").text


def permission_rows() -> dict[str, tuple[str, str, str]]:
    section = SPECIFICATION.read_text("utf-8").split("## Permissions")[1].split("\n## ")[0]
    rows = [
        [cell.strip() for cell in line.strip("|").split("|")]
        for line in section.splitlines()
        if line.startswith("|")
    ][2:]
    return {row[0]: (row[1], row[2], row[3]) for row in rows}


# Rows that no endpoint offers yet, with the phase that will build and test them.
LATER = {
    "Request a session or join an open seat": 3,
    "Accept, decline or cancel": 3,
    "Read request text, notes or reflections": 3,
}
# Tested by test_others_see_skills_but_not_goals_or_free_time.
NOBODY = {"See another member's goals"}


def test_the_code_matches_the_written_permission_table() -> None:
    rows = permission_rows()
    assert set(rows) == {a.value for a in Action} | set(LATER) | NOBODY
    for action in Action:
        member, organiser, outsider = rows[action.value]
        assert (member != "No") == (action in PERMISSIONS["member"]), action
        assert (organiser != "No") == (action in PERMISSIONS["organiser"]), action
        assert outsider == "No"
    for name in NOBODY:
        assert rows[name] == ("No", "No", "No")
