"""Invented spaces for the benchmark. The proportions are assumptions, not observations."""

import random
from uuid import UUID

from engine.model import Member, Space

SKILLS = [UUID(int=n) for n in range(1, 25)]
# How likely a skill is to be chosen: 6 popular, 8 ordinary and 10 rare.
POPULARITY = [6.0] * 6 + [3.0] * 8 + [1.0] * 10
RELATED = [(SKILLS[a], SKILLS[b]) for a, b in [(0, 14), (1, 6), (2, 7), (8, 15), (9, 16), (17, 18)]]


def _pick(rng: random.Random, weights: list[float], count: int, avoid: set[UUID]) -> list[UUID]:
    left = {s: w for s, w in zip(SKILLS, weights, strict=True) if s not in avoid}
    chosen = []
    for _ in range(count):
        chosen.append(rng.choices(list(left), list(left.values()))[0])
        del left[chosen[-1]]
    return chosen


def make_space(condition: str, size: int, number: int) -> Space:
    """In a mismatched space, the most wanted skills are the least taught."""
    rng = random.Random(f"v1-{condition}-{size}-{number}")
    offered = POPULARITY if condition == "balanced" else POPULARITY[::-1]
    members = []
    for _ in range(size):
        teaches = {s: rng.randint(1, 3) for s in _pick(rng, offered, rng.randint(1, 3), set())}
        learns = {}
        for skill in _pick(rng, POPULARITY, rng.randint(1, 3), set(teaches)):
            level = rng.randint(0, 2)
            learns[skill] = (level, rng.randint(level + 1, 3))
        week = []
        if rng.random() < 0.85:
            for day in sorted(rng.sample(range(7), rng.randint(2, 5))):
                start = day * 1440 + rng.randint(16, 20) * 60
                week.append((start, start + rng.randint(1, 3) * 60))
        members.append(
            Member(
                id=UUID(int=rng.getrandbits(128)),
                teaches=teaches,
                closed=frozenset(s for s in teaches if rng.random() < 0.1),
                learns=learns,
                goals=frozenset(list(learns)[:1] if rng.random() < 0.7 else ()),
                week=tuple(week),
                weekly_limit=rng.randint(1, 5),
            )
        )
    return Space(members, RELATED)
