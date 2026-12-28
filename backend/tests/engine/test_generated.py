"""Criteria 2.1 to 2.4 and 2.6, in 1,200 generated spaces."""

import dataclasses
import random
from uuid import UUID

import networkx as nx
import pytest

from engine.graph import (
    around,
    can_help,
    learned,
    links_of,
    shortest_path,
    skill_counts,
    swaps,
    what_if,
)
from engine.model import Space
from engine.suggest import suggest
from tests.engine import checker
from tests.engine.spaces import SEEDS, make_space

PARTS = 12
SLICES = [pytest.param(SEEDS[n::PARTS], id=f"part{n}") for n in range(PARTS)]


@pytest.mark.parametrize("seeds", SLICES)
def test_suggestions_are_eligible_true_and_in_the_written_order(seeds: range) -> None:
    people = related = gaps = 0
    for seed in seeds:
        space = make_space(seed)
        skills = sorted({s for m in space.members.values() for s in (*m.teaches, *m.learns)})
        for me in space.members.values():
            asks: list[UUID | None] = [None, *skills[seed % 3 :: 3]]
            for asked in asks:
                answer = suggest(space, me, asked)
                wanted = checker.wants(me) if asked is None else {asked}
                allowed = checker.expected_matches(space, me, wanted)
                for s in answer.people:
                    assert (s.member_id, s.wanted, s.taught) in allowed  # 2.1
                    assert checker.false_reasons(space, me, s) == []  # 2.2
                order = [s.member_id for s in answer.people]
                assert order == checker.expected_order(space, me, wanted)
                # Nothing is silent: each wanted skill has someone, or a stated gap.
                unmet = {w for w in wanted if not any(k[1] == w and k[2] == w for k in allowed)}
                assert {g.skill for g in answer.gaps} == unmet
                for g in answer.gaps:
                    assert g.closed + g.not_above + g.full == g.teachers
                people += len(order)
                related += sum(not s.direct for s in answer.people)
                gaps += len(answer.gaps)
    assert min(people, related, gaps) > 100  # The spaces really exercise each case.


@pytest.mark.parametrize("seeds", SLICES)
def test_the_order_does_not_depend_on_how_the_space_was_loaded(seeds: range) -> None:
    for seed in seeds:
        space = make_space(seed)
        rng = random.Random(seed)
        shuffled = []
        for m in space.members.values():
            t, w = list(m.teaches.items()), list(m.learns.items())
            rng.shuffle(t)
            rng.shuffle(w)
            shuffled.append(dataclasses.replace(m, teaches=dict(t), learns=dict(w)))
        rng.shuffle(shuffled)
        pairs = [(b, a) for a in space.related for b in space.related[a]]
        rng.shuffle(pairs)
        again = Space(shuffled, pairs, space.needed_first[::-1])
        for me in space.members.values():
            other_me = again.members[me.id]
            assert suggest(space, me) == suggest(again, other_me)
            assert around(space, me, "help_others", 5) == around(again, other_me, "help_others", 5)


def undirected(space: Space) -> nx.Graph:
    """Built from the raw fields, not from the engine's own list of links."""
    graph = nx.Graph()
    for m in space.members.values():
        graph.add_node(m.id)
        graph.add_edges_from((m.id, skill) for skill in {*m.teaches, *checker.wants(m)})
    graph.add_edges_from((a, b) for a in space.related for b in space.related[a])
    graph.add_edges_from(space.needed_first)
    return graph


def teaching(space: Space) -> nx.DiGraph:
    graph = nx.DiGraph()
    people = space.members.values()
    graph.add_nodes_from(space.members)
    graph.add_edges_from((a.id, b.id) for a in people for b in people if checker.swap_skills(a, b))
    return graph


def two_way(graph: nx.DiGraph, me: UUID) -> set[UUID]:
    cycles = nx.simple_cycles(graph, length_bound=2)
    return {other for cycle in cycles if me in cycle for other in cycle if other != me}


@pytest.mark.parametrize("seeds", SLICES)
def test_paths_and_swaps_agree_with_networkx(seeds: range) -> None:
    for seed in seeds:
        space = make_space(seed)
        graph, directed = undirected(space), teaching(space)
        links = set(links_of(space))
        cycles = [set(c) for c in nx.simple_cycles(directed, length_bound=2)]
        for me in space.members.values():
            lengths = nx.single_source_shortest_path_length(graph, me.id)
            for node in graph:
                path = shortest_path(space, me.id, node)
                assert (path is None) == (node not in lengths)
                if path is None:
                    continue
                assert len(path) == lengths[node]
                here = me.id
                for link in path:
                    assert link in links
                    assert here in (link.source, link.target)
                    here = link.target if here == link.source else link.source
                assert here == node
            assert swaps(space, me) == {o for c in cycles if me.id in c for o in c if o != me.id}
            assert set(can_help(space, me)) == set(directed.successors(me.id))


@pytest.mark.parametrize("seeds", SLICES)
def test_what_if_matches_a_full_recalculation(seeds: range) -> None:
    changed = 0
    for seed in seeds:
        space = make_space(seed)
        rng = random.Random(seed)
        before = teaching(space)
        skills = sorted({s for m in space.members.values() for s in (*m.teaches, *m.learns)})
        for me in rng.sample(list(space.members.values()), min(4, len(space.members))):
            for skill in rng.sample(skills, min(3, len(skills))):
                level = rng.randint(max(1, me.level(skill)), 3)
                result = what_if(space, me, skill, level)

                others = [m for m in space.members.values() if m.id != me.id]
                new_me = learned(me, skill, level)
                pairs = [(a, b) for a in space.related for b in space.related[a]]
                rebuilt = Space([*others, new_me], pairs, space.needed_first)
                after = teaching(rebuilt)
                old, new = two_way(before, me.id), two_way(after, me.id)
                assert result.new_swaps == new - old
                assert result.ended_swaps == old - new
                assert result.can_help == {
                    m.id
                    for m in others
                    if skill in checker.swap_skills(new_me, m) - checker.swap_skills(me, m)
                }
                changed += bool(result.can_help or result.new_swaps or result.ended_swaps)
    assert changed > 50


@pytest.mark.parametrize("seeds", SLICES)
def test_skill_counts_and_views_are_true(seeds: range) -> None:
    for seed in seeds:
        space = make_space(seed)
        people = space.members.values()
        for c in skill_counts(space):
            learners = [m for m in people if c.skill in checker.wants(m)]
            assert c.wanted == len(learners)
            assert c.offered == sum(
                c.skill in m.teaches and c.skill not in m.closed for m in people
            )
            assert c.without_match == sum(
                not any(checker.teaches_openly(h, m, c.skill) for h in people) for m in learners
            )
        links = set(links_of(space))
        for me in people:
            ranked = [s.member_id for s in suggest(space, me).people]
            for lens, expected in (
                ("help_me", set(ranked)),
                ("help_others", set(can_help(space, me))),
            ):
                view = around(space, me, lens, 3)  # type: ignore[arg-type]
                assert set(view.links) <= links
                assert view.people_total == len(expected)
                assert set(view.people) <= expected
                assert len(view.people) == min(3, len(expected))
                assert {
                    link.source for link in view.links if link.kind in {"teaches", "wants"}
                } <= {
                    me.id,
                    *view.people,
                }
                assert {link.target for link in view.links} <= set(view.skills)
            assert list(around(space, me, "help_me", 3).people) == ranked[:3]
