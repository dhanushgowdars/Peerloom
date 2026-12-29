"""Suggestions and the graph through the API, with stored profiles."""

import json
import threading
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from fastapi import FastAPI
from sqlalchemy import func, select, update
from sqlalchemy.orm import Session, joinedload

from app.discovery import service
from app.discovery.models import Recommendation
from app.models import Membership, MemberSkill
from seeds import sample
from seeds.skills import skill_id
from tests.conftest import NewPerson, Person, World, code_of, join, skill

THURSDAY = datetime(2026, 1, 8, 12, 0, tzinfo=UTC)


@pytest.fixture(autouse=True)
def fixed_week(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(service, "now", lambda: THURSDAY)


def teach(person: Person, space: str, name: str, level: int = 3, **more: Any) -> str:
    body = {"skill_id": skill(name), "direction": "teach", "level": level, **more}
    response = person.post(f"{space}/me/skills", body)
    assert response.status_code == 201, response.text
    return str(response.json()["id"])


def learn(person: Person, space: str, name: str, level: int = 0, target: int = 2) -> None:
    body = {"skill_id": skill(name), "direction": "learn", "level": level, "target_level": target}
    assert person.post(f"{space}/me/skills", body).status_code == 201


def free(person: Person, space: str, *slots: tuple[int, str, str], zone: str = "UTC") -> None:
    body = {"time_zone": zone, "slots": [dict(weekday=d, start=a, end=b) for d, a, b in slots]}
    assert person.put(f"{space}/me/availability", body).status_code == 200


def suggestions(person: Person, space: str, query: str = "") -> Any:
    response = person.get(f"{space}/suggestions{query}")
    assert response.status_code == 200, response.text
    return response.json()


def names(answer: Any) -> list[str]:
    return [item["person"]["display_name"] for item in answer["items"]]


# --- What is said -----------------------------------------------------------------------


def test_a_suggestion_explains_itself(world: World) -> None:
    me, other, space = world.member, world.organiser, world.space
    learn(me, space, "Figma", 1, 3)
    teach(me, space, "SQL", 2)
    goal = {"text": "Design my portfolio", "skill_id": skill("Figma")}
    assert me.post(f"{space}/me/goals", goal).status_code == 201
    assert me.patch("/me", {"time_zone": "Asia/Kolkata"}).status_code == 200
    free(me, space, (1, "18:00", "20:00"), zone="Asia/Kolkata")
    teach(other, space, "Figma", 3)
    learn(other, space, "SQL")
    free(other, space, (1, "13:00", "15:00"), (4, "09:00", "10:00"))

    answer = suggestions(me, space)
    item = answer["items"][0]
    assert item["person"] == {
        "id": other.ids["membership"],
        "display_name": "Olu",
        "portrait": None,
    }
    assert (item["wanted"]["name"], item["taught"]["name"], item["related"]) == (
        "Figma",
        "Figma",
        False,
    )
    said = {reason["code"]: reason for reason in item["reasons"]}
    assert list(said) == ["teaches_skill", "level_above", "serves_goal", "shared_time", "can_swap"]
    assert said["level_above"]["levels"] == 2
    assert said["serves_goal"]["goals"] == ["Design my portfolio"]
    assert said["can_swap"]["skills"] == [{"id": skill("SQL"), "name": "SQL"}]
    # 13:00 to 14:30 in UTC, shown in the reader's own time zone.
    assert said["shared_time"]["times"] == [
        {"weekday": 1, "start": "18:30", "end": "20:00", "minutes": 90}
    ]
    assert item["warnings"] == answer["gaps"] == answer["hints"] == []
    assert answer["time_zone"] == "Asia/Kolkata"
    assert suggestions(me, space) == answer


def test_there_is_no_score_or_percentage(world: World) -> None:
    learn(world.member, world.space, "SQL")
    teach(world.organiser, world.space, "SQL")
    body = json.dumps(suggestions(world.member, world.space)).lower()
    for word in ("score", "percent", "%", "accura", 'match"'):
        assert word not in body


@pytest.mark.parametrize("case", ["people", "related", "gap"])
def test_the_java_profile_that_failed_in_the_original_app(world: World, case: str) -> None:
    """Criterion 2.5. The original app answered with an empty list and nothing else."""
    learn(world.member, world.space, "Java")
    if case != "gap":
        teach(world.organiser, world.space, {"people": "Java", "related": "Kotlin"}[case])
    for query in ("", f"?skill_id={skill('Java')}"):
        answer = suggestions(world.member, world.space, query)
        if case == "gap":
            assert answer["items"] == []
        else:
            item = answer["items"][0]
            assert item["related"] == (case == "related")
            first = {"people": "teaches_skill", "related": "related_skill"}[case]
            assert item["reasons"][0]["code"] == first
        if case == "people":
            assert answer["gaps"] == []
        else:
            assert [(g["skill"]["name"], g["teachers"]) for g in answer["gaps"]] == [("Java", 0)]


def test_nobody_in_the_sample_space_gets_silence(app: FastAPI, db: Session) -> None:
    """Every learner sees a person or a stated gap for each skill they want."""
    with app.state.session_factory.begin() as session:
        sample.load_sample(session)
    people = db.scalars(
        select(Membership).options(joinedload(Membership.space), joinedload(Membership.user))
    ).all()
    java = 0
    for me in people:
        snapshot, myself, answer = service.get_suggestions(db, me, None, 100)
        covered = {s.wanted for s in answer.people} | {g.skill for g in answer.gaps}
        assert {s for s in myself.learns if myself.wants(s)} >= covered
        for wanted in filter(myself.wants, myself.learns):
            # Someone suggested for another skill may also be the only match for this one.
            direct = any(
                wanted in snapshot.space.members[s.member_id].teaches for s in answer.people
            )
            assert wanted in covered or direct
        if skill_id("Java") in myself.learns:
            java += 1
            match = next(s for s in answer.people if s.wanted == skill_id("Java"))
            assert not match.direct
            assert snapshot.names[match.member_id] == "Dina"
    assert java >= 5


# --- New people and missing information -------------------------------------------------


def test_a_new_member_is_told_what_to_add(world: World) -> None:
    teach(world.organiser, world.space, "SQL")
    answer = suggestions(world.member, world.space)
    assert answer["items"] == answer["gaps"] == []
    assert answer["hints"] == ["add_skills_to_learn", "add_free_time"]
    # They can still look for one skill before writing a profile.
    answer = suggestions(world.member, world.space, f"?skill_id={skill('SQL')}")
    assert names(answer) == ["Olu"]
    assert answer["hints"] == ["add_free_time"]
    assert [w["code"] for w in answer["items"][0]["warnings"]] == ["no_shared_time"]
    for lens in ("help_me", "help_others"):
        graph = world.member.get(f"{world.space}/graph?lens={lens}").json()
        assert (graph["people"], graph["links"]) == ([], [])


def test_the_only_member_of_a_space(new_person: NewPerson) -> None:
    alone = new_person()
    space = f"/spaces/{alone.post('/spaces', {'name': 'New'}).json()['id']}"
    learn(alone, space, "SQL")
    assert suggestions(alone, space)["gaps"][0]["teachers"] == 0
    assert alone.get(f"{space}/organiser/gaps").json()["items"][0]["without_match"] == 1


def test_a_closed_offer_is_a_stated_gap(world: World) -> None:
    learn(world.member, world.space, "SQL")
    teach(world.organiser, world.space, "SQL", open_to_requests=False)
    answer = suggestions(world.member, world.space)
    assert answer["items"] == []
    gap = answer["gaps"][0]
    assert (gap["teachers"], gap["closed"], gap["not_above"], gap["full"]) == (1, 1, 0, 0)


def test_the_limit_leaves_people_out_but_counts_them(world: World, new_person: NewPerson) -> None:
    learn(world.member, world.space, "SQL")
    for _ in range(3):
        helper = new_person("Helper")
        join(world.organiser, helper, world.space)
        teach(helper, world.space, "SQL", 2)
    full = suggestions(world.member, world.space)
    short = suggestions(world.member, world.space, "?limit=2")
    assert (len(short["items"]), short["total"]) == (2, 3)
    assert short["items"] == full["items"][:2]
    graph = world.member.get(f"{world.space}/graph?limit=2").json()
    assert [p["id"] for p in graph["people"]] == [i["person"]["id"] for i in short["items"]]
    assert graph["people_total"] == 3


@pytest.mark.parametrize(
    ("path", "status"),
    [
        ("suggestions?skill_id=00000000-0000-0000-0000-000000000000", (422, "unknown_skill")),
        ("suggestions?skill_id=x", (422, "invalid_input")),
        ("suggestions?limit=0", (422, "invalid_input")),
        ("graph?lens=everyone", (422, "invalid_input")),
        ("graph/path?to=00000000-0000-0000-0000-000000000000", (404, "not_found")),
        ("graph/path", (422, "invalid_input")),
    ],
)
def test_bad_questions(world: World, path: str, status: tuple[int, str]) -> None:
    assert code_of(world.member.get(f"{world.space}/{path}")) == status


# --- Boundaries and privacy -------------------------------------------------------------


def test_other_spaces_are_never_mixed_in(world: World) -> None:
    """The same person can be in two spaces, with a different profile in each."""
    learn(world.member, world.space, "SQL")
    teach(world.stranger, world.other_space, "SQL")
    assert names(suggestions(world.member, world.space)) == []

    theirs = world.stranger.post(f"{world.other_space}/skills", {"name": "Secret", "area": "X"})
    secret = theirs.json()["id"]
    member, space = world.member, world.space
    assert code_of(member.get(f"{space}/suggestions?skill_id={secret}"))[0] == 422
    assert member.get(f"{space}/graph/path?to={secret}").status_code == 404
    path = f"{space}/graph/path?to={world.stranger.ids['membership']}"
    assert member.get(path).status_code == 404
    assert (
        member.post(f"{space}/graph/what-if", {"skill_id": secret, "level": 1}).status_code == 422
    )

    join(world.organiser, world.stranger, world.space)
    assert names(suggestions(world.member, world.space)) == []  # Nothing is listed here yet.
    teach(world.stranger, world.space, "SQL")
    assert names(suggestions(world.member, world.space)) == ["Sol"]


def test_only_shared_hours_are_shown(world: World) -> None:
    """The permission row "See another member's free time"."""
    for me, other in [(world.member, world.organiser), (world.organiser, world.member)]:
        learn(me, world.space, "SQL" if me is world.member else "CSS")
        teach(other, world.space, "SQL" if me is world.member else "CSS")
        free(me, world.space, (0, "10:00", "11:00"))
        free(other, world.space, (0, "10:30", "13:07"), (2, "07:41", "09:00"))
        answer = suggestions(me, world.space)
        times = next(
            r["times"] for r in answer["items"][0]["reasons"] if r["code"] == "shared_time"
        )
        assert times == [{"weekday": 0, "start": "10:30", "end": "11:00", "minutes": 30}]
        assert "13:07" not in json.dumps(answer)
        assert "07:41" not in json.dumps(answer)


def test_missing_and_clashing_free_time_look_the_same(world: World) -> None:
    learn(world.member, world.space, "SQL")
    teach(world.organiser, world.space, "SQL")
    free(world.member, world.space, (0, "10:00", "11:00"))
    unknown = suggestions(world.member, world.space)
    free(world.organiser, world.space, (3, "10:00", "11:00"))
    assert suggestions(world.member, world.space) == unknown


def test_another_persons_goal_changes_nothing(world: World, db: Session) -> None:
    learn(world.member, world.space, "SQL")
    teach(world.organiser, world.space, "SQL")
    teach(world.member, world.space, "Git")
    learn(world.organiser, world.space, "Git")

    def everything() -> str:
        paths = ("suggestions", "graph", "graph?lens=help_others", "organiser/gaps")
        seen = [world.member.get(f"{world.space}/{p}").text for p in paths]
        body = {"skill_id": skill("CSS"), "level": 2}
        return "".join([*seen, world.member.post(f"{world.space}/graph/what-if", body).text])

    before = everything()
    for name in ("Git", "CSS", "SQL"):
        goal = {"text": "My private plan", "skill_id": skill(name)}
        assert world.organiser.post(f"{world.space}/me/goals", goal).status_code == 201
    assert everything() == before


def test_an_organiser_sees_counts_without_names(world: World) -> None:
    learn(world.member, world.space, "SQL", 1, 2)
    learn(world.member, world.space, "Git")
    teach(world.organiser, world.space, "SQL", 1)
    goal = {"text": "Private", "skill_id": skill("Rust")}
    assert world.member.post(f"{world.space}/me/goals", goal).status_code == 201
    response = world.organiser.get(f"{world.space}/organiser/gaps")
    rows = [
        (i["name"], i["wanted"], i["offered"], i["without_match"]) for i in response.json()["items"]
    ]
    assert rows == [("Git", 1, 0, 1), ("SQL", 1, 1, 1)]
    for private in ("Mina", "Rust", "Private", world.member.ids["membership"]):
        assert private not in response.text


# --- Membership and profile changes -----------------------------------------------------


@pytest.mark.parametrize("how", ["leaves", "is removed"])
def test_someone_who_goes_is_gone_everywhere(world: World, db: Session, how: str) -> None:
    learn(world.organiser, world.space, "SQL")
    teach(world.member, world.space, "SQL")
    learn(world.member, world.space, "Git")
    teach(world.organiser, world.space, "Git")
    assert names(suggestions(world.organiser, world.space)) == ["Mina"]
    assert names(suggestions(world.member, world.space)) == ["Olu"]
    assert db.scalar(select(func.count()).select_from(Recommendation)) == 2
    db.rollback()

    membership = world.member.ids["membership"]
    who = world.member if how == "leaves" else world.organiser
    assert who.delete(f"{world.space}/members/{membership}").status_code == 204

    assert db.scalar(select(func.count()).select_from(Recommendation)) == 0
    answer = suggestions(world.organiser, world.space)
    assert (answer["items"], answer["gaps"][0]["teachers"]) == ([], 0)
    for path in ("graph", "graph?lens=help_others", "organiser/gaps"):
        assert "Mina" not in world.organiser.get(f"{world.space}/{path}").text
        assert membership not in world.organiser.get(f"{world.space}/{path}").text
    path = f"{world.space}/graph/path?to={membership}"
    assert world.organiser.get(path).status_code == 404


def test_a_profile_change_shows_at_once(world: World) -> None:
    learn(world.member, world.space, "SQL")
    row = teach(world.organiser, world.space, "SQL")
    assert names(suggestions(world.member, world.space)) == ["Olu"]
    path = f"{world.space}/me/skills/{row}"
    assert world.organiser.patch(path, {"open_to_requests": False}).status_code == 200
    assert names(suggestions(world.member, world.space)) == []
    assert world.organiser.patch(path, {"open_to_requests": True}).status_code == 200
    assert world.organiser.delete(path).status_code == 204
    assert suggestions(world.member, world.space)["gaps"][0]["teachers"] == 0


# --- What is remembered -----------------------------------------------------------------


def test_stored_suggestions_hold_nothing_private(world: World, db: Session) -> None:
    learn(world.member, world.space, "SQL")
    teach(world.organiser, world.space, "SQL")
    goal = {"text": "Very private", "skill_id": skill("SQL")}
    world.member.post(f"{world.space}/me/goals", goal)
    free(world.member, world.space, (0, "10:00", "11:00"))
    free(world.organiser, world.space, (0, "10:00", "11:00"))
    suggestions(world.member, world.space)
    row = db.scalars(select(Recommendation)).one()
    assert row.rule_version == "1"
    assert row.reasons == [
        {"code": "teaches_skill"},
        {"code": "level_above", "levels": 3},
        {"code": "serves_goal"},
        {"code": "shared_time"},
    ]


def test_it_is_written_only_when_something_changed(world: World, db: Session) -> None:
    def row() -> tuple[Any, ...]:
        db.rollback()
        r = db.scalars(select(Recommendation).execution_options(populate_existing=True)).one()
        return r.id, r.created_at, r.input_hash

    learn(world.member, world.space, "SQL")
    teach(world.organiser, world.space, "SQL")
    suggestions(world.member, world.space)
    first = row()
    suggestions(world.member, world.space)
    assert row() == first
    assert world.organiser.patch(f"{world.space}/me", {"weekly_limit": 9}).status_code == 200
    suggestions(world.member, world.space)
    changed = row()
    assert changed[0] == first[0]
    assert changed[1:] != first[1:]


def test_old_suggestions_are_deleted(world: World, db: Session) -> None:
    learn(world.member, world.space, "SQL")
    row = teach(world.organiser, world.space, "SQL")
    suggestions(world.member, world.space)
    world.organiser.delete(f"{world.space}/me/skills/{row}")
    db.execute(update(Recommendation).values(created_at=func.now() - timedelta(days=31)))
    db.commit()
    suggestions(world.member, world.space)
    assert db.scalar(select(func.count()).select_from(Recommendation)) == 0


def test_nothing_is_stored_about_someone_who_is_leaving(
    world: World, db: Session, app: FastAPI
) -> None:
    learn(world.member, world.space, "SQL")
    teach(world.organiser, world.space, "SQL")
    leaving = Membership.id == world.organiser.ids["membership"]
    with app.state.session_factory.begin() as other:
        other.execute(select(Membership.id).where(leaving).with_for_update(key_share=True))
        # The answer does not wait for them, and nothing about them is written.
        assert names(suggestions(world.member, world.space)) == ["Olu"]
        assert db.scalar(select(func.count()).select_from(Recommendation)) == 0


@pytest.mark.parametrize("attempt", range(5))
def test_the_same_person_asking_many_times_at_once(world: World, db: Session, attempt: int) -> None:
    learn(world.member, world.space, "SQL")
    teach(world.organiser, world.space, "SQL")
    barrier, results = threading.Barrier(6), []

    def ask() -> None:
        barrier.wait()
        results.append(world.member.get(f"{world.space}/suggestions").status_code)

    threads = [threading.Thread(target=ask) for _ in range(6)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    assert results == [200] * 6
    assert db.scalar(select(func.count()).select_from(Recommendation)) == 1


# --- The graph --------------------------------------------------------------------------


def test_the_graph_shows_both_directions(world: World) -> None:
    me, other, space = world.member, world.organiser, world.space
    learn(me, space, "Java")
    teach(me, space, "SQL")
    teach(other, space, "Kotlin")
    learn(other, space, "SQL")
    mine, theirs = me.ids["membership"], other.ids["membership"]

    graph = me.get(f"{space}/graph").json()
    assert {(link["kind"], link["source"], link["target"]) for link in graph["links"]} == {
        ("wants", mine, skill("Java")),
        ("teaches", theirs, skill("Kotlin")),
        ("related", *sorted((skill("Java"), skill("Kotlin")))),
    }
    graph = me.get(f"{space}/graph?lens=help_others").json()
    assert {(link["kind"], link["source"], link["target"]) for link in graph["links"]} == {
        ("teaches", mine, skill("SQL")),
        ("wants", theirs, skill("SQL")),
    }
    assert [p["display_name"] for p in graph["people"]] == ["Olu"]


def test_a_path_starts_with_me(world: World) -> None:
    me, space = world.member, world.space
    learn(me, space, "SQL")
    teach(world.organiser, space, "SQL")
    path = me.get(f"{space}/graph/path?to={world.organiser.ids['membership']}").json()
    assert path["connected"] is True
    assert [n.get("display_name") or n["name"] for n in path["nodes"]] == ["Mina", "SQL", "Olu"]
    assert [link["kind"] for link in path["links"]] == ["wants", "teaches"]
    alone = me.get(f"{space}/graph/path?to={skill('Hindi')}").json()
    assert alone == {"connected": False, "nodes": [], "links": []}
    myself = me.get(f"{space}/graph/path?to={me.ids['membership']}").json()
    assert (myself["connected"], len(myself["nodes"]), myself["links"]) == (True, 1, [])


def test_what_if_saves_nothing(world: World, db: Session) -> None:
    me, space = world.member, world.space
    learn(world.organiser, space, "SQL")
    learn(me, space, "Git")
    teach(world.organiser, space, "Git")
    before = db.scalar(select(func.count()).select_from(MemberSkill))
    result = me.post(f"{space}/graph/what-if", {"skill_id": skill("SQL"), "level": 1}).json()
    assert [p["display_name"] for p in result["can_help"]] == ["Olu"]
    assert [p["display_name"] for p in result["new_swaps"]] == ["Olu"]
    assert result["ended_swaps"] == []
    db.rollback()
    assert db.scalar(select(func.count()).select_from(MemberSkill)) == before


def test_what_if_cannot_lower_a_level(world: World) -> None:
    teach(world.member, world.space, "SQL", 3)
    body = {"skill_id": skill("SQL"), "level": 2}
    response = world.member.post(f"{world.space}/graph/what-if", body)
    assert code_of(response) == (422, "invalid_level")


def test_names_are_only_ever_data(world: World) -> None:
    assert world.organiser.patch("/me", {"display_name": "<b>Olu</b>"}).status_code == 200
    learn(world.member, world.space, "SQL")
    teach(world.organiser, world.space, "SQL")
    response = world.member.get(f"{world.space}/suggestions")
    assert response.headers["content-type"] == "application/json"
    assert names(response.json()) == ["<b>Olu</b>"]
