"""Learning together and the combined list: the 20 written cases, and 1,000 generated spaces."""

from datetime import UTC, datetime, time, timedelta
from pathlib import Path
from uuid import UUID, uuid5
from zoneinfo import ZoneInfo

import pytest

from benchmark.together import checker
from benchmark.together.cases import CASES, Case, Person
from benchmark.together.spaces import make_awkward_space
from engine.combine import Item, combine
from engine.model import Member, Space
from engine.suggest import suggest
from engine.together import About, partners
from engine.week import make_week

NAMES = UUID(int=7)
WHO = ["me", "Ana", "Bo", "Cy", "Di", "Ed", "Flo"]


def id_of(name: str) -> UUID:
    return uuid5(NAMES, name)


def member(name: str, p: Person, case: Case) -> Member:
    def minute(clock: str) -> int:
        return int(clock[:2]) * 60 + int(clock[3:])

    slots = [(day, minute(a), minute(b), p.zone) for day, a, b in p.free]
    return Member(
        id=id_of(name),
        teaches={id_of(s): level for s, level in p.teaches.items()},
        learns={id_of(s): levels for s, levels in p.learns.items()},
        goals=frozenset(map(id_of, p.goals)),
        week=make_week(slots, case.week),
        weekly_limit=p.limit,
        sessions=p.busy,
    )


def about(p: Person) -> About:
    return About(
        together=frozenset(map(id_of, p.learns)) if p.together else frozenset(),
        languages=p.languages,
        department=p.department,
        institution=id_of(p.institution) if p.institution else None,
    )


def local(case: Case, minute: int, zone: str) -> tuple[int, str]:
    start = datetime.combine(case.week, time(), UTC) + timedelta(minutes=minute)
    there = start.astimezone(ZoneInfo(zone))
    return there.weekday(), f"{there:%H:%M}"


@pytest.mark.parametrize("case", CASES, ids=lambda c: c.id)
def test_written_cases(case: Case) -> None:
    people = {name: member(name, p, case) for name, p in case.people.items()}
    space = Space(people.values(), [(id_of("Java"), id_of("Kotlin"))])
    facts = {id_of(name): about(p) for name, p in case.people.items()}
    me = people["me"]
    show = None if case.show == "any" else case.show
    answer = combine(space, facts, me, show=show)  # type: ignore[arg-type]
    assert [i.person.member_id for i in answer.items] == [id_of(s.name) for s in case.expect]
    assert {g.skill for g in answer.gaps} == set(map(id_of, case.gaps))
    for item, expected in zip(answer.items, case.expect, strict=True):
        person = item.person
        codes = {r.code for r in (*person.reasons, *person.warnings)}
        assert item.relationship == expected.relationship
        assert item.exchange == expected.exchange
        assert (not person.direct) == expected.related
        assert set(expected.says) <= codes
        assert not codes & set(expected.never)
        if expected.times is not None:
            zone = case.people["me"].zone
            windows = [w for r in person.reasons for w in r.windows]
            shown = [(*local(case, a, zone), local(case, b, zone)[1]) for a, b in windows]
            assert tuple(shown) == expected.times
        assert checker.false_statements(space, facts, me, item) == []
    if case.id == "20":
        assert tuple(i.person for i in answer.items) == suggest(space, me).people


@pytest.mark.parametrize("part", range(10))
def test_generated_spaces_follow_the_written_rules(part: int) -> None:
    """Criteria C8 and C9, with seeds that the official run does not use."""
    met = {"together": 0, "mentor": 0, "exchange": 0, "hidden": 0}
    for number in range(part, 1000, 10):
        space, facts = make_awkward_space(number, "t1-tests")
        allowed = set()
        for me in space.members.values():
            true = checker.partners(space, facts, me)
            allowed |= {(me.id, *pair) for pair in true}
            order = [(p.member_id, p.wanted) for p in partners(space, facts, me)]
            assert order == checker.expected_order(space, facts, me)
            mixed = combine(space, facts, me).items
            assert checker.false_order(space, facts, me, mixed) == []
            for kind in ("mentor", "together", "exchange"):
                only = combine(space, facts, me, show=kind).items  # type: ignore[arg-type]
                for item in (*mixed, *only):
                    assert checker.false_statements(space, facts, me, item) == []
                    met[item.relationship] += 1
                assert all(i.relationship == kind or i.exchange for i in only)
                assert kind != "exchange" or all(i.exchange for i in only)
                met["exchange"] += kind == "exchange" and len(only)
            strict = combine(space, facts, me, only_shared_language=True)
            assert len(strict.items) + strict.hidden_by_language == len(mixed)
            met["hidden"] += strict.hidden_by_language
        assert all((b, a, skill) in allowed for a, b, skill in allowed)
    assert min(met.values()) > 50


def test_the_checker_does_not_use_the_engine() -> None:
    source = Path(checker.__file__).read_text("utf-8")
    assert "import engine" not in source
    assert "from engine" not in source


# --- The combined order -----------------------------------------------------------------

JAVA, KOTLIN, SQL = (UUID(int=n) for n in (1, 2, 3))


def crowd() -> tuple[Space, dict[UUID, About], Member]:
    """Three helpers and three partners for Java, and one helper for something related to SQL."""
    me = Member(UUID(int=10), teaches={KOTLIN: 3}, learns={JAVA: (0, 2), SQL: (0, 1)})
    helpers = [Member(UUID(int=n), teaches={JAVA: 2}) for n in (20, 21, 22)]
    helpers[2] = Member(UUID(int=22), teaches={JAVA: 2}, learns={KOTLIN: (0, 1)}, sessions=1)
    learners = [Member(UUID(int=n), learns={JAVA: (0, 2)}) for n in (30, 31)]
    learners.append(Member(UUID(int=32), learns={SQL: (0, 1)}))
    related = Member(UUID(int=40), teaches={UUID(int=4): 3})
    space = Space([me, *helpers, *learners, related], [(SQL, UUID(int=4))])
    return space, {m.id: About(together=frozenset(m.learns)) for m in (me, *learners)}, me


def kinds(items: tuple[Item, ...]) -> str:
    letters = {"mentor": "h", "together": "t"}
    return "".join(
        "x"
        if i.exchange
        else letters[i.relationship]
        if i.person.wanted == i.person.taught
        else "r"
        for i in items
    )


@pytest.mark.parametrize(
    ("prefer", "order"),
    [(None, "hhtxttr"), ("mentor", "hhxtrtt"), ("together", "tththxr"), ("exchange", "xhhtttr")],
)
def test_a_preference_changes_the_pattern(prefer: str | None, order: str) -> None:
    space, facts, me = crowd()
    shown = kinds(combine(space, facts, me, prefer=prefer).items)  # type: ignore[arg-type]
    # The two plain helpers and the exchange keep the order of version 1.
    usual = kinds(combine(space, facts, me, show="mentor").items)
    assert "".join(c for c in shown if c in "hx") == usual[:3] or prefer == "exchange"
    assert shown == order


def test_a_person_with_an_empty_list_can_ask_for_any_kind() -> None:
    space, facts, _ = crowd()
    teacher = space.members[UUID(int=20)]
    for show in (None, "mentor", "together", "exchange"):
        assert combine(space, facts, teacher, show=show).items == ()  # type: ignore[arg-type]


def test_the_language_filter_needs_a_language_of_my_own() -> None:
    space, facts, me = crowd()
    answer = combine(space, facts, me, only_shared_language=True)
    assert (len(answer.items), answer.hidden_by_language) == (7, 0)
