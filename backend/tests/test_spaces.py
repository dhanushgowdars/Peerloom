from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.models import Event, Invite
from tests.conftest import NewPerson, World, code_of, invite, join


def test_whoever_creates_a_space_organises_it(new_person: NewPerson) -> None:
    person = new_person()
    space = person.post("/spaces", {"name": "Robotics", "time_zone": "Asia/Kolkata"}).json()
    assert (space["my_role"], space["is_sample"]) == ("organiser", False)
    assert person.get("/spaces").json()["items"] == [space]
    assert person.get(f"/spaces/{space['id']}").json() == space


def test_rename_a_space(world: World) -> None:
    assert world.organiser.patch(world.space, {"name": "Rockets"}).json()["name"] == "Rockets"
    assert world.member.get(world.space).json()["name"] == "Rockets"
    assert world.stranger.get(world.other_space).json()["name"] == "Chess"


def test_one_person_can_have_different_roles(world: World) -> None:
    join(world.organiser, world.stranger, world.space)
    roles = {s["name"]: s["my_role"] for s in world.stranger.get("/spaces").json()["items"]}
    assert roles == {"Chess": "organiser", "Robotics": "member"}


# --- Invites ----------------------------------------------------------------------------


def test_codes_are_shown_once_and_forgive_typing(world: World, new_person: NewPerson) -> None:
    made = invite(world.organiser, world.space, max_uses=1)
    code = made.pop("code")
    assert made in world.organiser.get(f"{world.space}/invites").json()["items"]
    assert code not in world.organiser.get(f"{world.space}/invites").text
    typed = f" {code.lower().replace('-', ' ')} "
    assert new_person().post("/invites/accept", {"code": typed}).status_code == 200


def test_an_invite_stops_at_its_limit(world: World, new_person: NewPerson) -> None:
    code = invite(world.organiser, world.space, max_uses=1)["code"]
    first = new_person()
    assert first.post("/invites/accept", {"code": code}).status_code == 200
    assert first.post("/invites/accept", {"code": code}).status_code == 200  # Already a member
    assert code_of(new_person().post("/invites/accept", {"code": code})) == (
        404,
        "invite_not_valid",
    )


def test_bad_codes_all_look_the_same(world: World, new_person: NewPerson, db: Session) -> None:
    person = new_person()
    expired, cancelled = (invite(world.organiser, world.space) for _ in range(2))
    db.execute(
        update(Invite)
        .where(Invite.id == expired["id"])
        .values(expires_at=datetime.now(UTC) - timedelta(seconds=1))
    )
    db.commit()
    assert world.organiser.delete(f"{world.space}/invites/{cancelled['id']}").status_code == 204
    answers = [
        person.post("/invites/accept", {"code": code}).json()
        for code in (expired["code"], cancelled["code"], "AAAA-AAAA-AAAA-AAAA", "---")
    ]
    assert answers == [answers[0]] * 4
    assert answers[0]["code"] == "invite_not_valid"
    assert person.get("/spaces").json()["items"] == []


def test_a_cancelled_invite_is_gone(world: World) -> None:
    path = f"{world.space}/invites/{invite(world.organiser, world.space)['id']}"
    assert world.organiser.delete(path).status_code == 204
    assert world.organiser.delete(path).status_code == 404


def test_live_invites_are_limited(world: World) -> None:
    for _ in range(19):  # The world fixture already made one.
        invite(world.organiser, world.space)
    response = world.organiser.post(f"{world.space}/invites", {})
    assert code_of(response) == (409, "too_many_invites")


@pytest.mark.parametrize("body", [{"valid_days": 0}, {"valid_days": 91}, {"max_uses": 501}])
def test_invite_values(world: World, body: dict[str, int]) -> None:
    assert world.organiser.post(f"{world.space}/invites", body).status_code == 422


# --- Members ----------------------------------------------------------------------------


def test_members_are_listed_in_pages(world: World, new_person: NewPerson) -> None:
    for name in ("Zed", "abe", "Ben", "Ben"):
        join(world.organiser, new_person(name), world.space)
    names, cursor = [], None
    for _ in range(3):
        params = {"limit": 2, **({"cursor": cursor} if cursor else {})}
        page = world.member.get(f"{world.space}/members", params=params).json()
        names += [m["display_name"] for m in page["items"]]
        cursor = page["next_cursor"]
    assert names == ["abe", "Ben", "Ben", "Mina", "Olu", "Zed"]
    assert cursor is None


@pytest.mark.parametrize("cursor", ["x", "AAAA", "W10=", "WzEsMl0=", "bnVsbA==", "é"])
def test_a_broken_cursor_is_refused(world: World, cursor: str) -> None:
    response = world.member.get(f"{world.space}/members", params={"cursor": cursor})
    assert code_of(response) == (422, "invalid_cursor")


def test_change_a_role_and_back(world: World) -> None:
    path = f"{world.space}/members/{world.member.ids['membership']}"
    assert world.organiser.patch(path, {"role": "organiser"}).json()["role"] == "organiser"
    assert world.member.get(f"{world.space}/invites").status_code == 200
    assert world.organiser.patch(path, {"role": "member"}).json()["role"] == "member"
    assert world.member.get(f"{world.space}/invites").status_code == 403


def test_the_last_organiser_must_stay(world: World) -> None:
    me = f"{world.space}/members/{world.organiser.ids['membership']}"
    assert code_of(world.organiser.patch(me, {"role": "member"})) == (409, "last_organiser")
    assert code_of(world.organiser.delete(me)) == (409, "last_organiser")
    assert world.organiser.get(world.space).json()["my_role"] == "organiser"

    member = f"{world.space}/members/{world.member.ids['membership']}"
    world.organiser.patch(member, {"role": "organiser"})
    assert world.organiser.delete(me).status_code == 204
    assert world.organiser.get(world.space).status_code == 404


def test_someone_who_left_can_return_as_a_member(world: World) -> None:
    code = invite(world.organiser, world.space)["code"]
    member = f"{world.space}/members/{world.member.ids['membership']}"
    world.organiser.patch(member, {"role": "organiser"})
    assert world.member.delete(member).status_code == 204
    assert world.member.get(world.space).status_code == 404
    again = world.member.post("/invites/accept", {"code": code}).json()
    assert again["my_role"] == "member"


def test_someone_removed_needs_a_new_invite(world: World) -> None:
    old = invite(world.organiser, world.space)["code"]
    member = f"{world.space}/members/{world.member.ids['membership']}"
    assert world.organiser.delete(member).status_code == 204
    assert world.member.post("/invites/accept", {"code": old}).status_code == 404
    new = invite(world.organiser, world.space)["code"]
    assert world.member.post("/invites/accept", {"code": new}).status_code == 200


def test_own_weekly_limit(world: World) -> None:
    assert world.member.get(f"{world.space}/me").json()["weekly_limit"] == 3
    assert world.member.patch(f"{world.space}/me", {"weekly_limit": 5}).status_code == 200
    assert world.member.get(f"{world.space}/me").json()["weekly_limit"] == 5
    assert world.organiser.get(f"{world.space}/me").json()["weekly_limit"] == 3
    assert world.member.patch(f"{world.space}/me", {"weekly_limit": 0}).status_code == 422
    assert world.member.patch(f"{world.space}/me", {"role": "organiser"}).status_code == 422


def test_history_matches_what_happened(world: World, db: Session) -> None:
    member = f"{world.space}/members/{world.member.ids['membership']}"
    world.member.patch(member, {"role": "organiser"})  # Refused, so it leaves no event.
    world.organiser.patch(member, {"role": "organiser"})
    world.organiser.patch(world.space, {"name": "Rockets"})
    world.member.patch(f"{world.space}/me", {"weekly_limit": 4})
    world.organiser.delete(member)
    space_id = world.space.split("/")[-1]
    types = db.scalars(select(Event.type).where(Event.space_id == space_id))
    assert sorted(types) == [
        "invite.created",
        "member.joined",
        "member.removed",
        "member.role_changed",
        "member.updated",
        "space.created",
        "space.updated",
    ]
