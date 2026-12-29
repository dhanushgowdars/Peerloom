"""Criterion C23 and section 12: the list, loading it twice, marks, paths and sessions."""

import csv
import uuid
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urlsplit

import pytest
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.models import PathStep, Resource, Skill
from seeds import resources as seeds
from tests.booking import book, offers, ok
from tests.conftest import Clock, NewPerson, Person, World, code_of, crowd, skill

CHECKED = Path(__file__).parents[2] / "docs" / "evidence" / "resources" / "checked.csv"


def load(db: Session) -> None:
    seeds.load_resources(db)
    db.commit()


@pytest.fixture(autouse=True)
def loaded(app: Any, db: Session, clock: Clock) -> None:
    load(db)


def listed(person: Person, query: str = "") -> Any:
    return ok(person.get(f"/resources{query}"))


def mark(person: Person, id_: str, saved: bool = False, finished: bool = False) -> Any:
    return person.put(f"/resources/{id_}/mark", {"saved": saved, "finished": finished})


def test_every_listed_link_was_checked_and_matched_its_title() -> None:
    with CHECKED.open(encoding="utf-8") as file:
        rows = {row["url"]: row for row in csv.DictReader(file)}
    for entry in seeds.RESOURCES:
        row = rows[entry.url]
        assert (row["result"], row["status"]) == ("ok", "200"), entry.url
        assert entry.url.startswith("https://")
        assert 0 <= entry.level_from <= entry.level_to <= 3
    assert len({e.url for e in seeds.RESOURCES}) == len(seeds.RESOURCES)
    beginners = [e for e in seeds.RESOURCES if "youtube" in e.url and e.level_from == 0]
    assert len(beginners) >= 8


def test_loading_again_changes_nothing_and_a_removed_link_is_retired(
    world: World, db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    count = select(func.count()).select_from(Resource)
    before, steps = db.scalar(count), db.scalar(select(func.count()).select_from(PathStep))
    load(db)
    assert db.scalar(count) == before
    assert db.scalar(select(func.count()).select_from(PathStep)) == steps

    gone = seeds.RESOURCES[0]
    id_ = str(seeds.resource_id(gone.url))
    ok(mark(world.member, id_, saved=True))
    monkeypatch.setattr(seeds, "RESOURCES", seeds.RESOURCES[1:])
    load(db)
    assert db.scalar(count) == before  # Never deleted
    assert id_ not in [r["id"] for r in listed(world.member)["items"]]
    assert [r["id"] for r in listed(world.member, "?saved=true")["items"]] == [id_]
    assert code_of(mark(world.organiser, id_, saved=True)) == (404, "not_found")
    ok(mark(world.member, id_))  # Whoever saved it can still let it go

    monkeypatch.undo()
    load(db)
    assert id_ in [r["id"] for r in listed(world.member)["items"]]


def test_a_link_whose_skill_is_missing_is_left_out(db: Session) -> None:
    db.execute(delete(Resource))
    db.execute(delete(Skill).where(Skill.name == "Git"))
    load(db)  # Does not fail
    assert (
        db.scalar(select(func.count()).select_from(PathStep).where(PathStep.path == "git-together"))
        == 0
    )
    assert db.scalar(select(func.count()).select_from(Resource)) > 40


def test_filters_and_the_web_search(world: World) -> None:
    found = listed(world.member, f"?skill_id={skill('Python')}&level=0&language=hi")
    assert found["items"]
    for item in found["items"]:
        assert (item["language"], item["skill"]["name"]) == ("hi", "Python")
        assert item["level_from"] <= 0 <= item["level_to"]
    url = urlsplit(found["search_url"])
    assert (url.scheme, url.netloc, url.path) == ("https", "www.youtube.com", "/results")
    assert parse_qs(url.query) == {"search_query": ["Python beginner tutorial in Hindi"]}
    assert listed(world.member)["search_url"] is None
    found = listed(world.member, f"?skill_id={skill('C++')}")
    assert found["search_url"] == "https://www.youtube.com/results?search_query=C%2B%2B+tutorial"
    response = world.member.get(f"/resources?skill_id={uuid.UUID(int=1)}")
    assert code_of(response) == (422, "unknown_skill")


def test_saving_and_finishing_are_only_mine(world: World) -> None:
    id_ = listed(world.member)["items"][0]["id"]
    made = ok(mark(world.member, id_, saved=True, finished=True))
    assert (made["saved"], made["finished"]) == (True, True)
    theirs = listed(world.organiser)["items"][0]
    assert (theirs["saved"], theirs["finished"]) == (False, False)
    assert code_of(mark(world.member, str(uuid.UUID(int=1)), saved=True)) == (404, "not_found")


def test_shared_paths(world: World) -> None:
    paths = {p["path"]: p for p in ok(world.member.get("/paths"))["items"]}
    python = paths["python-together"]
    assert python["title"] == "Python from zero, together"
    assert [s["title"] for s in python["steps"]] == [
        "Fundamentals", "Variables and types", "Conditions and loops", "Functions", "Exercises",
    ]  # fmt: skip
    for path in paths.values():
        assert all(step["do_together"] for step in path["steps"])


def test_resources_of_a_session(world: World, new_person: NewPerson) -> None:
    offers(world.organiser, world.space, "SQL")
    made = book(world.member, world.organiser, world.space)
    path = f"{world.space}/sessions/{made['id']}/resources"
    ids = [r["id"] for r in listed(world.member)["items"][:11]]
    assert ok(world.member.get(path)) == {"items": []}

    chosen = [ids[2], ids[0], ids[2]]
    got = ok(world.member.put(path, {"resource_ids": chosen}))["items"]
    assert [r["id"] for r in got] == [ids[2], ids[0]]
    assert ok(world.organiser.get(path))["items"] == got

    assert code_of(world.member.put(path, {"resource_ids": ids})) == (422, "invalid_input")
    unknown = {"resource_ids": [str(uuid.UUID(int=1))]}
    assert code_of(world.member.put(path, unknown)) == (422, "unknown_resource")
    (other,) = crowd(world, new_person, "Nia")
    assert code_of(other.get(path)) == (404, "not_found")
    assert code_of(other.put(path, {"resource_ids": []})) == (404, "not_found")

    cancel = f"{world.space}/sessions/{made['id']}/cancel"
    ok(world.organiser.post(cancel, {"version": made["version"]}))
    assert code_of(world.member.put(path, {"resource_ids": []})) == (409, "already_cancelled")
    assert len(ok(world.member.get(path))["items"]) == 2
