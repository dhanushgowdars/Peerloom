"""Small cases worked out by hand."""

from datetime import date
from uuid import UUID

import pytest

from engine.graph import around, shortest_path, skill_counts, swaps, what_if
from engine.model import Member, Space
from engine.suggest import Gap, Reason, suggest
from engine.week import WEEK_MINUTES, make_week, shared_windows

JAVA, KOTLIN, SQL, FIGMA = (UUID(int=n) for n in range(101, 105))
MONDAY = date(2026, 1, 5)
EVENING = ((1080, 1200),)


def person(n: int, **values: object) -> Member:
    return Member(id=UUID(int=n), **values)  # type: ignore[arg-type]


ME = person(1, learns={JAVA: (0, 2)}, week=EVENING)


def first(space: Space, me: Member = ME) -> UUID | None:
    people = suggest(space, me).people
    return people[0].member_id if people else None


# --- Order ------------------------------------------------------------------------------


def test_the_score_is_the_written_sum() -> None:
    me = person(1, teaches={SQL: 3}, learns={JAVA: (0, 2)}, goals=frozenset({JAVA}), week=EVENING)
    other = person(
        2, teaches={JAVA: 3}, learns={SQL: (0, 1)}, week=((1080, 1140),), weekly_limit=4, sessions=1
    )
    suggestion = suggest(Space([me, other]), me).people[0]
    unit = 1200 * 232792560
    # Goal 35, level 25 x 0.7, time 25 x half, mutual 15, less 50 x a quarter
    assert suggestion.score == (35 + 17.5 + 12.5 + 15 - 12.5) * unit
    assert suggestion.reasons == (
        Reason("teaches_skill", (JAVA,)),
        Reason("level_above", (JAVA,), levels=3),
        Reason("serves_goal", (JAVA,)),
        Reason("shared_time", windows=((1080, 1140),)),
        Reason("can_swap", (SQL,)),
    )


@pytest.mark.parametrize(
    ("better", "worse"),
    [
        ({"teaches": {JAVA: 2}}, {"teaches": {JAVA: 3}}),
        ({"week": EVENING}, {"week": ((0, 60),)}),
        ({"week": EVENING}, {"week": ()}),
        ({"week": ()}, {"week": ((0, 60),)}),
        ({"sessions": 0}, {"sessions": 1}),
        ({"sessions": 1, "weekly_limit": 4}, {"sessions": 1, "weekly_limit": 2}),
    ],
    ids=["level", "time", "known time", "unknown is not zero", "free week", "room left"],
)
@pytest.mark.parametrize("ids", [(2, 3), (3, 2)])
def test_each_value_changes_the_order(
    better: dict[str, object], worse: dict[str, object], ids: tuple[int, int]
) -> None:
    base = {"teaches": {JAVA: 2}, "week": EVENING}
    a, b = person(ids[0], **{**base, **better}), person(ids[1], **{**base, **worse})
    assert first(Space([ME, a, b])) == a.id


def test_ties_do_not_all_go_to_one_helper() -> None:
    helpers = [person(n, teaches={JAVA: 2}) for n in range(2, 6)]
    learners = [person(n, learns={JAVA: (0, 2)}) for n in range(100, 180)]
    space = Space([*helpers, *learners])
    chosen = [first(space, learner) for learner in learners]
    assert all(chosen.count(helper.id) >= 10 for helper in helpers)


# --- Finding ----------------------------------------------------------------------------


def test_a_direct_match_comes_before_a_better_related_one() -> None:
    me = person(1, learns={JAVA: (0, 2), FIGMA: (0, 2)}, week=EVENING)
    related = person(2, teaches={KOTLIN: 2}, week=EVENING)
    direct = person(3, teaches={FIGMA: 3}, week=((0, 60),), sessions=2)
    answer = suggest(Space([me, related, direct], [(KOTLIN, JAVA)]), me)
    assert [(s.member_id.int, s.direct) for s in answer.people] == [(3, True), (2, False)]
    assert answer.people[1].reasons[0] == Reason("related_skill", (KOTLIN, JAVA))
    assert answer.gaps == (Gap(JAVA, 0, 0, 0, 0),)


def test_related_skills_are_not_used_when_someone_teaches_the_skill() -> None:
    space = Space(
        [ME, person(2, teaches={KOTLIN: 2}), person(3, teaches={JAVA: 1})], [(JAVA, KOTLIN)]
    )
    assert [s.member_id.int for s in suggest(space, ME).people] == [3]


def test_a_gap_says_why() -> None:
    me = person(1, learns={JAVA: (1, 3)})
    space = Space(
        [
            me,
            person(2, teaches={JAVA: 3}, closed=frozenset({JAVA})),
            person(3, teaches={JAVA: 1}),
            person(4, teaches={JAVA: 2}, sessions=3),
            person(5, teaches={JAVA: 2}, sessions=1, weekly_limit=1),
        ]
    )
    answer = suggest(space, me)
    assert answer.people == ()
    assert answer.gaps == (Gap(JAVA, teachers=4, closed=1, not_above=1, full=2),)


def test_a_new_person_with_nothing_entered() -> None:
    me = person(1)
    space = Space([me, person(2, teaches={JAVA: 2})])
    assert suggest(space, me).people == suggest(space, me).gaps == ()
    assert suggest(space, me, JAVA).people[0].member_id.int == 2  # They can still look around.
    assert suggest(Space([me]), me, JAVA).gaps == (Gap(JAVA, 0, 0, 0, 0),)
    assert (
        around(space, me, "help_me", 9).people == around(space, me, "help_others", 9).people == ()
    )


def test_a_target_already_reached_is_not_a_want() -> None:
    me = person(1, teaches={JAVA: 2}, learns={JAVA: (0, 2)})
    assert suggest(Space([me, person(2, teaches={JAVA: 3})]), me).people == ()


# --- Graph ------------------------------------------------------------------------------


def test_a_shortest_path_reads_as_a_sentence() -> None:
    ben = person(2, teaches={FIGMA: 2}, learns={JAVA: (0, 1)})
    space = Space([ME, ben, person(3, teaches={SQL: 1})])
    path = shortest_path(space, ME.id, FIGMA)
    assert path is not None
    assert [(link.kind, link.source.int, link.target.int) for link in path] == [
        ("wants", 1, 101),
        ("wants", 2, 101),
        ("teaches", 2, 104),
    ]
    assert shortest_path(space, ME.id, SQL) is None
    assert shortest_path(space, ME.id, ME.id) == []


def test_learning_something_can_start_and_end_a_swap() -> None:
    me = person(1, teaches={SQL: 2}, learns={JAVA: (0, 1)})
    old = person(2, teaches={JAVA: 1}, learns={SQL: (0, 1)})
    other = person(3, learns={JAVA: (0, 2)})
    space = Space([me, old, other])
    assert swaps(space, me) == {old.id}
    result = what_if(space, me, JAVA, 1)
    assert (result.can_help, result.new_swaps, result.ended_swaps) == ({other.id}, set(), {old.id})


def test_skill_counts() -> None:
    space = Space([ME, person(2, teaches={JAVA: 1}, closed=frozenset({JAVA}))])
    count = skill_counts(space)[0]
    assert (count.wanted, count.offered, count.without_match) == (1, 0, 1)


# --- Time -------------------------------------------------------------------------------


def test_people_in_different_time_zones_share_the_same_moment() -> None:
    kolkata = make_week([(0, 18 * 60, 20 * 60, "Asia/Kolkata")], MONDAY)
    berlin = make_week([(0, 13 * 60, 15 * 60, "Europe/Berlin")], MONDAY)
    assert kolkata == ((750, 870),)
    assert shared_windows(kolkata, berlin) == ((750, 840),)


def test_clock_changes_move_the_shared_time() -> None:
    slot = [(2, 18 * 60, 20 * 60, "Europe/Berlin")]
    winter, summer = make_week(slot, MONDAY), make_week(slot, date(2026, 7, 6))
    assert winter[0][0] - summer[0][0] == 60
    # The clock moves forward on Sunday 29 March 2026, so 02:15 to 02:45 does not exist.
    spring = date(2026, 3, 23)
    assert make_week([(6, 120, 180, "Europe/Berlin")], spring) == ()
    assert make_week([(6, 60, 240, "Europe/Berlin")], spring) == ((6 * 1440, 6 * 1440 + 120),)


def test_time_over_the_end_of_the_week_is_one_window() -> None:
    # Monday from midnight in Kolkata is still Sunday evening in UTC.
    early = make_week([(0, 0, 9 * 60, "Asia/Kolkata")], MONDAY)
    assert early == ((0, 210), (WEEK_MINUTES - 330, WEEK_MINUTES))
    assert shared_windows(early, early) == ((WEEK_MINUTES - 330, WEEK_MINUTES + 210),)


def test_touching_slots_join_and_short_ones_are_ignored() -> None:
    day = make_week([(0, 600, 615, "UTC"), (0, 615, 630, "UTC"), (1, 600, 629, "UTC")], MONDAY)
    assert day == ((600, 630), (2040, 2069))
    assert shared_windows(day, day) == ((600, 630),)
