"""Study profiles: what people say about themselves, and who can see it."""

import re
import uuid
from collections.abc import Callable
from datetime import UTC, datetime
from typing import Any

import pytest
from sqlalchemy import delete, func, select, text
from sqlalchemy.orm import Session

from app.about.lists import LANGUAGES
from app.models import (
    Block,
    Event,
    Institution,
    LearnerProfile,
    Membership,
    MemberSkill,
    Sandbox,
    SkillLink,
    User,
)
from seeds.institutions import INSTITUTIONS
from seeds.skills import LINKS, MORE_LINKS, MORE_SKILLS, SKILLS
from tests.booking import offers, ok, wants
from tests.conftest import NewPerson, Person, World, code_of, crowd

MINE = "/me/learner-profile"
FULL: dict[str, Any] = {
    "department": "cse",
    "semester": 5,
    "country_code": "IN",
    "city": "Bengaluru",
    "languages": [
        {"code": "kn", "comfort": "fluent"},
        {"code": "en", "comfort": "conversational"},
    ],
    "resource_language": "en",
    "interests": ["open_source", "games"],
    "study_styles": ["exercises"],
    "meeting_preference": "online",
    "only_shared_language": True,
    "show_in_communities": True,
    "portrait": "peeps-07",
}


# --- The lists --------------------------------------------------------------------------


def test_the_lists_are_public_and_complete(visitor: Callable[[], Person]) -> None:
    lists = ok(visitor().get("/lists"))
    codes = {name: [i["code"] for i in items] for name, items in lists.items() if name[0] != "p"}
    assert all(len(set(found)) == len(found) for found in codes.values())
    assert codes["departments"][:3] == ["cse", "ise", "aiml"]
    assert all(re.fullmatch("[a-z]{2}", code) for code in codes["languages"])
    assert all(re.fullmatch("[A-Z]{2}", code) for code in codes["countries"])
    assert len(codes["countries"]) == 249
    assert {"0_morning", "6_night"} <= set(codes["usual_times"])
    assert len(codes["usual_times"]) == 28
    assert (lists["portraits"][0], lists["portraits"][-1]) == ("peeps-01", "peeps-24")


def test_new_skills_do_not_change_the_first_ones(db: Session) -> None:
    """The sample and both benchmarks are made from the first list."""
    first = {name for names in SKILLS.values() for name in names}
    new = {name for names in MORE_SKILLS.values() for name in names}
    assert len(first) == 38
    assert len(new) == 16
    assert not first & new
    assert db.scalar(select(func.count()).select_from(SkillLink)) == len(LINKS) + len(MORE_LINKS)
    # No new link joins two of the first skills.
    assert not [link for link in MORE_LINKS if {link[0], link[1]} <= first]


# --- One's own profile ------------------------------------------------------------------


def test_everything_is_empty_until_it_is_entered(world: World) -> None:
    assert ok(world.member.get(MINE)) == {
        "institution": None,
        "department": None,
        "semester": None,
        "country_code": None,
        "city": None,
        "languages": [],
        "resource_language": None,
        "interests": [],
        "study_styles": [],
        "meeting_preference": None,
        "only_shared_language": False,
        "show_in_communities": True,
        "portrait": None,
    }


def test_a_profile_is_replaced_as_a_whole(world: World, db: Session) -> None:
    me = world.member
    college = ok(me.get("/institutions?query=IISc"))["items"][0]
    saved = ok(me.put(MINE, {**FULL, "institution_id": college["id"]}))
    assert saved == {**FULL, "institution": college} == ok(me.get(MINE))
    assert ok(me.get("/me"))["user"]["portrait"] == "peeps-07"
    members = ok(world.organiser.get(f"{world.space}/members"))["items"]
    assert [m["portrait"] for m in members] == ["peeps-07", None]

    again = ok(me.put(MINE, {"city": "Mysuru"}))
    assert (again["city"], again["department"], again["institution"]) == ("Mysuru", None, None)
    assert (again["languages"], again["portrait"]) == ([], None)
    assert db.scalar(select(func.count()).select_from(LearnerProfile)) == 1


@pytest.mark.parametrize(
    "change",
    [
        {"department": "magic"},
        {"semester": 0},
        {"semester": 13},
        {"country_code": "in"},
        {"country_code": "ZZ"},
        {"languages": [{"code": "Kannada", "comfort": "fluent"}]},
        {"languages": [{"code": "kn", "comfort": "native"}]},
        {"languages": [{"code": "kn", "comfort": "fluent"}] * 2},
        {"languages": [{"code": c, "comfort": "fluent"} for c in list(LANGUAGES)[:9]]},
        {"interests": ["games", "games"]},
        {"interests": ["fame"]},
        {"study_styles": ["sleeping"]},
        {"resource_language": "xx"},
        {"meeting_preference": "never"},
        {"portrait": "https://example.com/me.png"},
        {"portrait": "peeps-25"},
        {"show_in_communities": None},
        {"age": 20},
    ],
)  # fmt: skip
def test_wrong_values_are_refused(world: World, change: dict[str, Any]) -> None:
    assert code_of(world.member.put(MINE, change)) == (422, "invalid_input")


def test_an_unknown_institution_is_refused_and_nothing_is_saved(world: World) -> None:
    body = {**FULL, "institution_id": str(uuid.uuid4())}
    assert code_of(world.member.put(MINE, body)) == (422, "unknown_institution")
    assert ok(world.member.get(MINE))["portrait"] is None


# --- Institutions -----------------------------------------------------------------------


@pytest.mark.parametrize(
    ("query", "first"),
    [
        ("IISc", "Indian Institute of Science (IISc)"),
        ("iit bom", "Indian Institute of Technology Bombay (IIT Bombay)"),
        ("bengaluru rvce", "R.V. College of Engineering (RVCE)"),
        ("university of", "University of California, Berkeley (UC Berkeley)"),
        ("são paulo", "Universidade de São Paulo (USP)"),
    ],
)
def test_institutions_are_found_by_any_word(world: World, query: str, first: str) -> None:
    items = ok(world.member.get("/institutions", params={"query": query}))["items"]
    assert items[0]["name"] == first
    assert len(items) <= 10


def test_searching_is_literal_and_limited(world: World) -> None:
    def names(query: str) -> list[str]:
        found = ok(world.member.get("/institutions", params={"query": query}))
        return [item["name"] for item in found["items"]]

    assert names("%") == names("_") == names("nowhere at all") == []
    assert len(names("")) == 10
    assert code_of(world.member.get("/institutions?query=%00")) == (422, "invalid_input")


def test_the_starting_list_has_no_repeats(db: Session) -> None:
    listed = [(c, name.lower()) for c, rows in INSTITUTIONS.items() for name, _ in rows]
    assert len(set(listed)) == len(listed) == db.scalar(select(func.count(Institution.id)))


def test_adding_an_institution_twice_gives_the_same_one(world: World) -> None:
    body = {"name": " Example  College of Tests ", "city": "Hassan", "country_code": "IN"}
    first = ok(world.member.post("/institutions", body))
    assert first["name"] == "Example College of Tests"
    again = {**body, "name": "example college OF tests", "city": None}
    assert ok(world.organiser.post("/institutions", again)) == first
    elsewhere = ok(world.member.post("/institutions", {**body, "country_code": "LK"}))
    assert elsewhere["id"] != first["id"]
    for bad in ({"name": "X"}, {"name": "A\x00BC"}, {"country_code": "India"}):
        assert code_of(world.member.post("/institutions", {**body, **bad}))[0] == 422


def test_an_invented_person_cannot_change_the_shared_list(world: World, db: Session) -> None:
    db.execute(text("UPDATE users SET is_sample = true WHERE display_name = 'Mina'"))
    db.commit()
    body = {"name": "Invented College", "country_code": "IN"}
    assert code_of(world.member.post("/institutions", body)) == (403, "sample_account")
    known = {"name": "Indian Institute of Science (IISc)", "country_code": "IN"}
    assert ok(world.member.post("/institutions", known))["city"] == "Bengaluru"


# --- What others see --------------------------------------------------------------------


def about(world: World, viewer: Person | None = None) -> Any:
    path = f"{world.space}/members/{world.member.ids[world.space]}"
    return ok((viewer or world.organiser).get(path))["about"]


def test_members_see_what_someone_chose_to_show(world: World, db: Session) -> None:
    me = world.member
    assert about(world) is None
    ok(me.put(MINE, {"resource_language": "en", "study_styles": ["videos"]}))
    assert about(world) is None  # Those two are only for the person themselves.

    college = ok(me.get("/institutions?query=IISc"))["items"][0]
    ok(me.put(MINE, {**FULL, "institution_id": college["id"]}))
    names = ("department", "semester", "country_code", "city", "languages", "interests",
             "meeting_preference")  # fmt: skip
    expected = {n: FULL[n] for n in names}
    expected |= {"institution": "Indian Institute of Science (IISc)", "time_zone": "UTC"}
    assert about(world) == expected

    ok(me.put(MINE, {**FULL, "show_in_communities": False}))
    assert about(world) is None
    ok(me.put(MINE, FULL))
    users = dict(tuple(row) for row in db.execute(select(User.display_name, User.id)))
    db.add(Block(blocker_id=users["Mina"], blocked_id=users["Olu"]))
    db.commit()
    assert about(world) is None


def test_no_language_is_ever_guessed(world: World, new_person: NewPerson) -> None:
    """Criterion C13: not from a name, a country, a browser or a language skill."""
    [eva] = crowd(world, new_person, "Française")
    offers(eva, world.space, "French", "Hindi")
    eva.client.headers["Accept-Language"] = "fr-FR"
    ok(eva.put(MINE, {"country_code": "FR", "city": "Paris"}))
    assert ok(eva.get(MINE))["languages"] == []
    me = world.member
    wants(me, world.space, "French")
    ok(me.put(MINE, {"languages": [{"code": "fr", "comfort": "fluent"}]}))
    [item] = ok(me.get(f"{world.space}/suggestions?relationship=any"))["items"]
    codes = {r["code"] for r in item["reasons"] + item["warnings"]}
    assert "language_not_listed" in codes
    assert not {"shared_language", "partly_shared_language", "no_shared_language"} & codes


def test_deleting_an_account_removes_the_profile(world: World, db: Session) -> None:
    from tests.conftest import PASSWORD

    ok(world.member.put(MINE, FULL))
    done = world.member.post("/me/delete", {"current_password": PASSWORD})
    assert done.status_code == 204
    assert db.scalar(select(func.count()).select_from(LearnerProfile)) == 0
    assert db.scalar(select(func.count()).select_from(MemberSkill)) == 0
    assert db.scalar(select(func.count()).select_from(User).where(User.portrait.is_not(None))) == 0


def test_saving_a_profile_is_an_event_except_for_a_guest(world: World, db: Session) -> None:
    ok(world.member.put(MINE, FULL))
    ok(world.member.put(MINE, FULL))  # Nothing changed
    events = select(func.count()).select_from(Event).where(Event.type == "profile.updated")
    assert db.scalar(events) == 1

    copy = Sandbox(
        scenario="test", variant=1, profile={}, expires_at=datetime(2100, 1, 1, tzinfo=UTC)
    )
    db.add(copy)
    db.flush()
    guest = db.scalars(select(User).where(User.display_name == "Olu")).one()
    db.execute(delete(Membership).where(Membership.user_id == guest.id))
    guest.sandbox_id = copy.id
    db.commit()
    ok(world.organiser.put(MINE, FULL))
    assert db.scalar(events) == 1  # It has no space, so it could never be deleted with the guest.
    assert ok(world.organiser.get(MINE)) == {**FULL, "institution": None}
