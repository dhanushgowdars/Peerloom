"""Criteria 1.3 and 1.4: who can do what, in their own space and in someone else's."""

import re
import uuid
from collections.abc import Callable
from pathlib import Path
from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.routing import APIRoute
from fastapi.testclient import TestClient

from app import clock as app_clock
from app.permissions import PERMISSIONS, Action
from tests import (
    routes_about,
    routes_activity,
    routes_guests,
    routes_network,
    routes_resources,
    routes_videos,
)
from tests.booking import AT, HOUR, ask, book, offers, ok, propose, when
from tests.conftest import PASSWORD, Clock, Person, World, code_of, invite, join, skill

SPECIFICATION = Path(__file__).parents[2] / "docs" / "PRODUCT_SPECIFICATION.md"
MISSING = str(uuid.UUID(int=0))
WEEK = {"time_zone": "UTC", "slots": []}
SWAP = {"to": "{id}", "learn": when(name="Git"), "teach": when(AT + 2 * HOUR, name="Figma")}


@pytest.fixture(autouse=True)
def fixed_clock(clock: Clock) -> None:
    pass


# Every space route: its action, a valid body, and the kind of thing its path names.
# A route missing from this table fails the build.
ROUTES: dict[tuple[str, str], tuple[Action, Any, str]] = {
    ("GET", ""): (Action.VIEW_SPACE, None, ""),
    ("PATCH", ""): (Action.MANAGE_SPACE, {"name": "New"}, ""),
    ("GET", "/members"): (Action.VIEW_SPACE, None, ""),
    ("GET", "/member-skills"): (Action.VIEW_SPACE, None, ""),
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
    ("GET", "/organiser/unanswered"): (Action.VIEW_GAPS, None, ""),
    ("GET", "/members/{membership_id}/leaving-preview"): (
        Action.LEAVE_SPACE,
        None,
        "membership",
    ),
    ("GET", "/requests"): (Action.READ_PRIVATE, None, ""),
    ("POST", "/requests"): (Action.ASK, {"to": "{id}", **when(name="Git")}, "partner"),
    ("POST", "/requests/{request_id}/accept"): (Action.ANSWER, None, "received"),
    ("POST", "/requests/{request_id}/decline"): (Action.ANSWER, None, "received"),
    ("POST", "/requests/{request_id}/withdraw"): (Action.ANSWER, None, "sent"),
    ("POST", "/requests/{request_id}/counter"): (
        Action.ANSWER,
        {"starts_at": (AT + 3 * HOUR).isoformat()},
        "received",
    ),
    ("POST", "/swaps"): (Action.ASK, SWAP, "partner"),
    ("POST", "/swaps/{swap_id}/accept"): (Action.ANSWER, None, "swap received"),
    ("POST", "/swaps/{swap_id}/decline"): (Action.ANSWER, None, "swap received"),
    ("POST", "/swaps/{swap_id}/withdraw"): (Action.ANSWER, None, "swap sent"),
    ("GET", "/waiting"): (Action.READ_PRIVATE, None, ""),
    ("GET", "/sessions"): (Action.READ_PRIVATE, None, ""),
    ("GET", "/sessions/open"): (Action.ASK, None, ""),
    ("GET", "/sessions/{session_id}"): (Action.READ_PRIVATE, None, "session"),
    ("PATCH", "/sessions/{session_id}"): (
        Action.ANSWER,
        {"version": 1, "agenda": "Joins"},
        "session",
    ),
    ("POST", "/sessions/{session_id}/seats"): (Action.ASK, None, "open"),
    ("GET", "/sessions/{session_id}/cancellation-preview"): (Action.ANSWER, None, "session"),
    ("POST", "/sessions/{session_id}/cancel"): (Action.ANSWER, {"version": 1}, "session"),
    ("POST", "/sessions/{session_id}/keep"): (Action.ANSWER, None, "swap half"),
    ("GET", "/sessions/{session_id}/replacements"): (Action.ANSWER, None, "lost"),
    ("POST", "/sessions/{session_id}/reflections"): (
        Action.ANSWER,
        {"happened": True},
        "past",
    ),
}
# Each part of the product lists its own routes, so that they can be built side by side.
PARTS = (
    routes_about,
    routes_activity,
    routes_guests,
    routes_network,
    routes_resources,
    routes_videos,
)
for part in PARTS:
    ROUTES |= part.SPACE_ROUTES
# Routes outside a space: those that need an account, and those that do not.
SIGNED_IN = {
    ("GET", "/me"),
    ("PATCH", "/me"),
    ("POST", "/me/delete"),
    ("GET", "/me/deletion-preview"),
    ("POST", "/me/email"),
    ("POST", "/me/password"),
    ("POST", "/auth/sign-out-others"),
    ("GET", "/spaces"),
    ("POST", "/spaces"),
    ("POST", "/invites/accept"),
}
PUBLIC = {
    ("GET", "/health"),
    ("POST", "/auth/demo"),
    ("POST", "/auth/register"),
    ("POST", "/auth/sign-in"),
    ("POST", "/auth/sign-out"),
}
SPACE = "/api/v1/spaces/{space_id}"
CASES = [pytest.param(m, p, *case, id=f"{m} {p or '/'}") for (m, p), case in ROUTES.items()]


class Things(dict[str, str]):
    """Makes a session, request or swap when it is first needed, in the state it is needed in."""

    def __init__(self, person: Person, other: Person, world: World, first: dict[str, str]) -> None:
        super().__init__(first)
        self.me, self.other, self.space = person, other, world.space
        self.organiser = world.organiser

    def __missing__(self, kind: str) -> str:
        me, other, space = self.me, self.other, self.space
        for person in (me, other):
            offers(person, space, "Git", "Figma")
        if kind in {"received", "sent"}:
            a, b = (other, me) if kind == "received" else (me, other)
            self[kind] = ok(ask(a, b, space, name="Git"))["id"]
        elif kind in {"swap received", "swap sent"}:
            a, b = (other, me) if kind == "swap received" else (me, other)
            made = propose(a, b, space, ("Git", AT), ("Figma", AT + 2 * HOUR))
            self[kind] = ok(made)["id"]
        elif kind == "swap half":  # Mine to teach, after the other half was cancelled
            id_ = ok(propose(other, me, space, ("Git", AT), ("Figma", AT + 2 * HOUR)))["id"]
            mine, theirs = ok(me.post(f"{space}/swaps/{id_}/accept"))["sessions"]
            path = f"{space}/sessions/{theirs['id']}/cancel"
            ok(other.post(path, {"version": theirs["version"]}))
            self[kind] = mine["id"]
        elif kind == "session":
            self[kind] = book(other, me, space, name="Git")["id"]
        elif kind == "lost":
            made = book(me, other, space, name="Git")
            path = f"{space}/sessions/{made['id']}/cancel"
            ok(other.post(path, {"version": made["version"]}))
            self[kind] = made["id"]
        elif kind == "past":
            self[kind] = book(other, me, space, name="Git")["id"]
            app_clock.now.time = AT + 2 * HOUR  # type: ignore[attr-defined]
        elif kind == "partner":
            self[kind] = other.ids[space]
        elif kind == "open":  # Taught by the other person, with someone else in the first seat
            made = book(self.third(), other, space, name="Git", seats=2)
            self[kind] = made["id"]
        else:
            raise KeyError(kind)
        return self[kind]

    def third(self) -> Person:
        person = Person(TestClient(self.me.client.app, raise_server_exceptions=False))
        name = {"display_name": "Theo", "email": "theo@example.com", "password": PASSWORD}
        person.csrf = ok(person.post("/auth/register", name))["csrf_token"]
        join(self.organiser, person, self.space)
        return person


def own(person: Person, world: World) -> dict[str, str]:
    """Things in a space that belong to one person, for use in paths."""
    space = world.space
    row = {"skill_id": skill("SQL"), "direction": "teach", "level": 2}
    goal = {"text": "Private goal", "skill_id": skill("SQL")}
    other = world.organiser if person is world.member else world.member
    first = {
        "": "",
        "membership": person.ids["membership"],
        "skill": person.post(f"{space}/me/skills", row).json()["id"],
        "goal": person.post(f"{space}/me/goals", goal).json()["id"],
        "invite": invite(world.organiser, space)["id"],
    }
    return Things(person, other, world, first)


def fill_in(path: str, id_: str) -> str:
    return re.sub(r"\{\w+\}", id_, path)


def with_id(body: Any, id_: str) -> Any:
    return {**body, "to": id_} if body and "to" in body else body


# --- Someone outside the space (1.3) ----------------------------------------------------


def test_no_space_route_is_left_out(app: FastAPI) -> None:
    documented = {
        (method.upper(), path.removeprefix(SPACE))
        for path, methods in app.openapi()["paths"].items()
        if "{space_id}" in path
        for method in methods
    }
    assert documented == {(method, path.split("?")[0]) for method, path in ROUTES}


def test_every_other_route_says_who_can_use_it(app: FastAPI) -> None:
    documented = {
        (method.upper(), path.removeprefix("/api/v1"))
        for path, methods in app.openapi()["paths"].items()
        if "{space_id}" not in path
        for method in methods
    }
    listed = [route for part in PARTS for route in (*part.SIGNED_IN, *part.PUBLIC)]
    listed += [*SIGNED_IN, *PUBLIC]
    assert sorted(listed) == sorted(documented)  # Also refuses a route that is listed twice


@pytest.mark.parametrize(
    ("method", "path"), [*SIGNED_IN, *(r for part in PARTS for r in part.SIGNED_IN)]
)
def test_personal_routes_need_someone_signed_in(
    visitor: Callable[[], Person], method: str, path: str
) -> None:
    """Nothing is said about the address or the body before it is known who asks."""
    response = visitor().call(
        method, fill_in(path, MISSING), {"bad": 1} if method != "GET" else None
    )
    assert code_of(response) == (401, "not_signed_in")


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
    id_ = own(world.member, world)[kind]
    real, body = world.space + fill_in(path, id_), with_id(body, id_)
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
    things = own(world.member, world)
    things[kind]  # Made before they leave
    membership = world.member.ids["membership"]
    assert world.organiser.delete(f"{world.space}/members/{membership}").status_code == 204
    id_ = things[kind]
    response = world.member.call(method, world.space + fill_in(path, id_), with_id(body, id_))
    assert code_of(response) == (404, "not_found")


@pytest.mark.parametrize(
    ("method", "path", "action", "body", "kind"), [c for c in CASES if c.values[4]]
)
def test_things_from_another_space_do_not_exist_here(
    world: World, method: str, path: str, action: Action, body: Any, kind: str
) -> None:
    """An organiser cannot reach another space's things through their own space's address."""
    theirs = own(world.member, world)[kind]
    response = world.stranger.call(
        method, world.other_space + fill_in(path, theirs), with_id(body, theirs)
    )
    assert code_of(response) == (404, "not_found")


# --- Members and organisers (1.4) -------------------------------------------------------


@pytest.mark.parametrize("role", ["member", "organiser"])
@pytest.mark.parametrize(("method", "path", "action", "body", "kind"), CASES)
def test_each_role_can_do_exactly_what_the_table_says(
    world: World, method: str, path: str, action: Action, body: Any, kind: str, role: str
) -> None:
    person: Person = getattr(world, role)
    things = own(person, world)
    if role == "organiser" and kind == "membership":
        things[kind] = world.member.ids["membership"]
    id_ = things[kind]
    response = person.call(method, world.space + fill_in(path, id_), with_id(body, id_))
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
    theirs = own(owner, world)[kind]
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


# Tested by test_others_see_skills_but_not_goals_or_free_time.
NOBODY = {"See another member's goals"}


def test_the_code_matches_the_written_permission_table() -> None:
    rows = permission_rows()
    assert set(rows) == {a.value for a in Action} | NOBODY
    for action in Action:
        member, organiser, outsider = rows[action.value]
        assert (member != "No") == (action in PERMISSIONS["member"]), action
        assert (organiser != "No") == (action in PERMISSIONS["organiser"]), action
        assert outsider == "No"
    for name in NOBODY:
        assert rows[name] == ("No", "No", "No")
