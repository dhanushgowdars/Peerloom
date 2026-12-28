"""Who can help, in what order, and why."""

import math
from dataclasses import dataclass
from uuid import UUID

from engine.model import Member, Space, can_teach, taught_wants, tie_break
from engine.week import shared_windows

WEIGHTS = {"goal": 35, "level": 25, "time": 25, "mutual": 15}
FULL_WEEK_PENALTY = 50
SHOWN_WINDOWS = 3

# Scores are whole numbers, so that they are exact and equal scores are really equal.
_LIMITS = math.lcm(*range(1, 21))


@dataclass(frozen=True)
class Reason:
    code: str
    skills: tuple[UUID, ...] = ()
    levels: int = 0
    windows: tuple[tuple[int, int], ...] = ()


@dataclass(frozen=True)
class Match:
    """One eligible person for one wanted skill. `taught` differs when it is related."""

    member: Member
    wanted: UUID
    taught: UUID
    levels: int

    @property
    def direct(self) -> bool:
        return self.wanted == self.taught


@dataclass(frozen=True)
class Suggestion:
    member_id: UUID
    wanted: UUID
    taught: UUID
    direct: bool
    reasons: tuple[Reason, ...]
    warnings: tuple[Reason, ...]
    score: int


@dataclass(frozen=True)
class Gap:
    """Why nobody can be suggested for exactly this skill. The last three add up to `teachers`."""

    skill: UUID
    teachers: int
    closed: int
    not_above: int
    full: int


@dataclass(frozen=True)
class Answer:
    people: tuple[Suggestion, ...]
    gaps: tuple[Gap, ...]


def wanted_skills(me: Member) -> tuple[UUID, ...]:
    return tuple(sorted(skill for skill in me.learns if me.wants(skill)))


def _eligible(space: Space, me: Member, wanted: UUID, taught: UUID) -> list[Match]:
    return [
        Match(other, wanted, taught, other.level(taught) - me.level(taught))
        for other in space.teachers.get(taught, [])
        if can_teach(other, me, taught) and not other.full
    ]


def _gap(space: Space, me: Member, skill: UUID) -> Gap:
    teachers = [other for other in space.teachers.get(skill, []) if other.id != me.id]
    asked = [other for other in teachers if skill not in other.closed]
    above = [other for other in asked if can_teach(other, me, skill)]
    return Gap(
        skill, len(teachers), len(teachers) - len(asked), len(asked) - len(above), len(above)
    )


def find(space: Space, me: Member, skills: tuple[UUID, ...]) -> tuple[list[Match], tuple[Gap, ...]]:
    """Follow me -> skill -> person, or one step through a related skill if that finds nobody."""
    matches: list[Match] = []
    gaps = []
    for skill in skills:
        direct = _eligible(space, me, skill, skill)
        matches += direct
        if not direct:
            gaps.append(_gap(space, me, skill))
            for other_skill in sorted(space.related.get(skill, ())):
                matches += _eligible(space, me, skill, other_skill)
    return matches, tuple(gaps)


def _judge(me: Member, match: Match) -> Suggestion:
    other = match.member
    goal = match.wanted in me.goals
    windows = shared_windows(me.week, other.week)
    minutes = min(sum(end - start for start, end in windows), 120)
    if not me.week or not other.week:
        minutes = 30  # A quarter of the full value, because it is unknown.
    swaps = taught_wants(me, other)

    # Each value is a whole number of 1/1200ths.
    points = (
        WEIGHTS["goal"] * (1200 if goal else 600 if me.wants(match.wanted) else 0)
        + WEIGHTS["level"] * (1200 if match.levels <= 2 else 840)
        + WEIGHTS["time"] * minutes * 10
        + WEIGHTS["mutual"] * (1200 if swaps else 0)
    )
    load = FULL_WEEK_PENALTY * 1200 * other.sessions * (_LIMITS // other.weekly_limit)

    reasons = [Reason("teaches_skill", (match.taught,))]
    if not match.direct:
        reasons = [Reason("related_skill", (match.taught, match.wanted))]
    reasons.append(Reason("level_above", (match.taught,), levels=match.levels))
    if goal:
        reasons.append(Reason("serves_goal", (match.wanted,)))
    if windows:
        reasons.append(Reason("shared_time", windows=windows[:SHOWN_WINDOWS]))
    if swaps:
        reasons.append(Reason("can_swap", swaps))
    return Suggestion(
        member_id=other.id,
        wanted=match.wanted,
        taught=match.taught,
        direct=match.direct,
        reasons=tuple(reasons),
        warnings=() if windows else (Reason("no_shared_time"),),
        score=points * _LIMITS - load,
    )


def suggest(space: Space, me: Member, skill: UUID | None = None) -> Answer:
    """Rank people for one skill, or for everything on the learning list."""
    matches, gaps = find(space, me, wanted_skills(me) if skill is None else (skill,))
    judged = [_judge(me, match) for match in matches]
    judged.sort(
        key=lambda s: (not s.direct, -s.score, tie_break(me.id, s.member_id), s.wanted, s.taught)
    )
    people: dict[UUID, Suggestion] = {}
    for suggestion in judged:
        people.setdefault(suggestion.member_id, suggestion)  # Each person once, at their best.
    return Answer(tuple(people.values()), gaps)
