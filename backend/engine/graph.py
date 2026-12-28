"""Questions about how people and skills connect."""

from collections import deque
from dataclasses import dataclass, replace
from typing import Literal
from uuid import UUID

from engine.model import Member, Space, can_teach, taught_wants, tie_break
from engine.suggest import suggest, wanted_skills

# "learned" is only used for completed sessions, which the engine does not see.
LinkKind = Literal["teaches", "wants", "related", "needed_first", "learned"]


@dataclass(frozen=True, order=True)
class Link:
    """`teaches` and `wants` go from a person to a skill. The others join two skills."""

    kind: LinkKind
    source: UUID
    target: UUID


def links_of(space: Space) -> list[Link]:
    """Every link, with the one to prefer first when two join the same pair."""
    people = space.members.values()
    links = [Link("teaches", m.id, skill) for m in people for skill in sorted(m.teaches)]
    links += [Link("wants", m.id, skill) for m in people for skill in wanted_skills(m)]
    links += [
        Link("related", a, b)
        for a in sorted(space.related)
        for b in sorted(space.related[a])
        if a < b
    ]
    return links + [Link("needed_first", a, b) for a, b in space.needed_first]


def shortest_path(space: Space, start: UUID, end: UUID) -> list[Link] | None:
    """The fewest links from one person or skill to another, in either direction."""
    around: dict[UUID, dict[UUID, Link]] = {}
    for link in links_of(space):
        around.setdefault(link.source, {}).setdefault(link.target, link)
        around.setdefault(link.target, {}).setdefault(link.source, link)
    came_from: dict[UUID, tuple[UUID, Link] | None] = {start: None}
    waiting = deque([start])
    while waiting and end not in came_from:
        here = waiting.popleft()
        for there, link in around.get(here, {}).items():
            if there not in came_from:
                came_from[there] = (here, link)
                waiting.append(there)
    if end not in came_from:
        return None
    path = []
    step = came_from[end]
    while step is not None:
        path.append(step[1])
        step = came_from[step[0]]
    return path[::-1]


def swaps(space: Space, me: Member) -> set[UUID]:
    """People who can teach me something I want, and want something I can teach."""
    return {
        other.id
        for skill in wanted_skills(me)
        for other in space.teachers.get(skill, [])
        if can_teach(other, me, skill) and taught_wants(me, other)
    }


def can_help(space: Space, me: Member) -> dict[UUID, tuple[UUID, ...]]:
    """People who want something I can teach, with the skills."""
    found: dict[UUID, list[UUID]] = {}
    for skill in sorted(me.teaches):
        for other in space.learners.get(skill, []):
            if can_teach(me, other, skill):
                found.setdefault(other.id, []).append(skill)
    return {person: tuple(skills) for person, skills in found.items()}


@dataclass(frozen=True)
class WhatIf:
    """What changes if one person learned one skill and was open to teaching it."""

    can_help: frozenset[UUID]  # New people to help with this skill
    new_swaps: frozenset[UUID]
    ended_swaps: frozenset[UUID]  # The other person only had this skill to offer in return


def learned(me: Member, skill: UUID, level: int) -> Member:
    return replace(me, teaches={**me.teaches, skill: level}, closed=me.closed - {skill})


def what_if(space: Space, me: Member, skill: UUID, level: int) -> WhatIf:
    """Look only at people who want or teach the skill. Nobody else can be affected."""
    after = learned(me, skill, level)
    helped, gained, lost = set(), set(), set()
    touched = {m.id: m for m in space.learners.get(skill, []) + space.teachers.get(skill, [])}
    touched.pop(me.id, None)
    for other in touched.values():
        if (
            other.wants(skill)
            and can_teach(after, other, skill)
            and not can_teach(me, other, skill)
        ):
            helped.add(other.id)
        before_swap = bool(taught_wants(other, me) and taught_wants(me, other))
        after_swap = bool(taught_wants(other, after) and taught_wants(after, other))
        if after_swap and not before_swap:
            gained.add(other.id)
        if before_swap and not after_swap:
            lost.add(other.id)
    return WhatIf(frozenset(helped), frozenset(gained), frozenset(lost))


Lens = Literal["help_me", "help_others"]


@dataclass(frozen=True)
class View:
    """The part of the graph around one person. Everyone shown is one step from being useful."""

    people: tuple[UUID, ...]
    people_total: int
    skills: tuple[UUID, ...]
    links: tuple[Link, ...]


def around(space: Space, me: Member, lens: Lens, limit: int) -> View:
    links: set[Link] = set()
    if lens == "help_me":
        skills = set(wanted_skills(me))
        links |= {Link("wants", me.id, skill) for skill in skills}
        found = suggest(space, me).people
        order = [s.member_id for s in found]
        for s in found[:limit]:
            skills.add(s.taught)
            links.add(Link("teaches", s.member_id, s.taught))
            if not s.direct:
                links.add(Link("related", *sorted((s.taught, s.wanted))))
            # Someone may also teach other things on the list.
            other = space.members[s.member_id]
            links |= {Link("teaches", other.id, skill) for skill in taught_wants(other, me)}
    else:
        skills = set(me.teaches) - me.closed
        links |= {Link("teaches", me.id, skill) for skill in skills}
        helped = can_help(space, me)
        partners = swaps(space, me)
        order = sorted(
            helped, key=lambda p: (p not in partners, -len(helped[p]), tie_break(me.id, p))
        )
        links |= {Link("wants", p, skill) for p in order[:limit] for skill in helped[p]}
    return View(tuple(order[:limit]), len(order), tuple(sorted(skills)), tuple(sorted(links)))


@dataclass(frozen=True)
class SkillCount:
    skill: UUID
    wanted: int
    offered: int  # People who teach it and are open to requests
    without_match: int  # Learners for whom nobody is open and at a higher level


def skill_counts(space: Space) -> list[SkillCount]:
    """Wanted against offered, for every skill that someone wants or teaches."""
    counts = []
    for skill in sorted(set(space.learners) | set(space.teachers)):
        learners = space.learners.get(skill, [])
        offering = [m for m in space.teachers.get(skill, []) if skill not in m.closed]
        alone = sum(not any(can_teach(m, learner, skill) for m in offering) for learner in learners)
        counts.append(SkillCount(skill, len(learners), len(offering), alone))
    return counts
