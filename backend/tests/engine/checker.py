"""Works out the rules again, from the written document, in a different way.

It reads the raw fields of a space but calls nothing in the engine. Free time is one bit for
each minute of the week, and scores are fractions.
"""

import hashlib
import re
from fractions import Fraction
from functools import cache
from typing import Any
from uuid import UUID

MINUTES = 10080


def level(person: Any, skill: UUID) -> int:
    now = 0
    if skill in person.teaches:
        now = person.teaches[skill]
    if skill in person.learns and person.learns[skill][0] > now:
        now = person.learns[skill][0]
    return now


def wants(person: Any) -> set[UUID]:
    return {s for s, (_, target) in person.learns.items() if target > level(person, s)}


def teaches_openly(helper: Any, learner: Any, skill: UUID) -> bool:
    if helper.id == learner.id or skill not in helper.teaches or skill in helper.closed:
        return False
    return level(helper, skill) - level(learner, skill) >= 1


def eligible(helper: Any, learner: Any, skill: UUID) -> bool:
    return teaches_openly(helper, learner, skill) and helper.sessions < helper.weekly_limit


@cache
def bits(week: tuple[tuple[int, int], ...]) -> int:
    free = 0
    for start, end in week:
        free |= ((1 << (end - start)) - 1) << start
    return free


@cache
def shared(a: tuple[tuple[int, int], ...], b: tuple[tuple[int, int], ...]) -> list[tuple[int, int]]:
    both = bits(a) & bits(b)
    if not both:
        return []
    line = bin(both)[2:].zfill(MINUTES)[::-1]
    runs = [(m.start(), m.end()) for m in re.finditer("1+", line)]
    if len(runs) > 1 and runs[0][0] == 0 and runs[-1][1] == MINUTES:
        runs = [*runs[1:-1], (runs[-1][0], MINUTES + runs[0][1])]
    return [run for run in runs if run[1] - run[0] >= 30]


def expected_matches(space: Any, me: Any, skills: set[UUID]) -> dict[tuple[UUID, UUID, UUID], bool]:
    """Every allowed (person, wanted, taught), and whether it is direct."""
    found = {}
    for skill in skills:
        direct = [m for m in space.members.values() if eligible(m, me, skill)]
        for m in direct:
            found[m.id, skill, skill] = True
        if not direct:
            for near in space.related.get(skill, ()):
                for m in space.members.values():
                    if eligible(m, me, near):
                        found[m.id, skill, near] = False
    return found


def swap_skills(me: Any, other: Any) -> set[UUID]:
    return {s for s in wants(other) if teaches_openly(me, other, s)}


def score(me: Any, other: Any, wanted: UUID, taught: UUID) -> Fraction:
    goal = Fraction(1) if wanted in me.goals else Fraction(int(wanted in wants(me)), 2)
    above = level(other, taught) - level(me, taught)
    fit = Fraction(7, 10) if above == 3 else Fraction(1)
    if me.week and other.week:
        hours = Fraction(sum(b - a for a, b in shared(me.week, other.week)), 60)
        time = min(hours / 2, Fraction(1))
    else:
        time = Fraction(1, 4)
    mutual = 1 if swap_skills(me, other) else 0
    total = 35 * goal + 25 * fit + 25 * time + 15 * mutual
    return total - 50 * Fraction(other.sessions, other.weekly_limit)


def expected_order(space: Any, me: Any, skills: set[UUID]) -> list[UUID]:
    best: dict[UUID, tuple[bool, Fraction]] = {}
    for (person, wanted, taught), direct in expected_matches(space, me, skills).items():
        value = (not direct, -score(me, space.members[person], wanted, taught))
        best[person] = min(best.get(person, value), value)
    return sorted(best, key=lambda p: (*best[p], hashlib.sha256(me.id.bytes + p.bytes).hexdigest()))


def false_reasons(space: Any, me: Any, s: Any) -> list[str]:
    """Codes of anything said about a suggestion that is untrue, missing or unexpected."""
    other = space.members[s.member_id]
    windows = shared(me.week, other.week)
    truth = {
        "level_above": level(other, s.taught) - level(me, s.taught),
        "serves_goal": (s.wanted,) if s.wanted in me.goals else None,
        "shared_time": tuple(windows[:3]) or None,
        "can_swap": tuple(sorted(swap_skills(me, other))) or None,
        "teaches_skill": (s.taught,) if s.wanted == s.taught else None,
        "related_skill": (s.taught, s.wanted) if s.wanted != s.taught else None,
        "no_shared_time": None if windows else True,
    }
    said: dict[str, Any] = {}
    for reason in s.reasons + s.warnings:
        said[reason.code] = {
            "level_above": reason.levels,
            "shared_time": reason.windows,
            "no_shared_time": True,
        }.get(reason.code, reason.skills)
    wrong = [code for code in truth.keys() | said.keys() if truth.get(code) != said.get(code)]
    if s.taught not in other.teaches or s.taught in other.closed:
        wrong.append("taught")
    if s.wanted != s.taught and s.taught not in space.related.get(s.wanted, ()):
        wrong.append("related")
    return wrong
