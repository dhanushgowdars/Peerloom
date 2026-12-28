"""Small generated spaces that are deliberately awkward, for checking rules rather than quality."""

import random
from uuid import UUID

from engine.model import Member, Space

SEEDS = range(1200)


def uid(rng: random.Random) -> UUID:
    return UUID(int=rng.getrandbits(128))


def make_space(seed: int) -> Space:
    """Closed offers, full weeks, missing times, met targets, skills in both lists, and gaps."""
    rng = random.Random(f"rules-{seed}")
    skills = [uid(rng) for _ in range(rng.randint(2, 12))]
    members = []
    for _ in range(rng.randint(1, 28)):
        teaches = {
            s: rng.randint(1, 3) for s in rng.sample(skills, rng.randint(0, 3) % len(skills))
        }
        learns = {}
        for s in rng.sample(skills, rng.randint(0, 3) % len(skills)):
            level = rng.randint(0, 2)
            learns[s] = (level, rng.randint(level + 1, 3))
        week = []
        at = rng.randint(0, 2000)
        for _ in range(rng.choice([0, 2, 4, 6])):
            end = at + rng.choice([15, 30, 45, 120, 600])
            if end > 10080:
                break
            week.append((at, end))
            at = end + rng.randint(1, 2500)
        if week and rng.random() < 0.2:  # Free over the end of the week
            week = [(0, 90), *[w for w in week if w[0] > 90 and w[1] < 9900], (9960, 10080)]
        limit = rng.randint(1, 20)
        members.append(
            Member(
                id=uid(rng),
                teaches=teaches,
                closed=frozenset(s for s in teaches if rng.random() < 0.15),
                learns=learns,
                goals=frozenset(s for s in skills if rng.random() < 0.2),
                week=tuple(week),
                weekly_limit=limit,
                sessions=rng.choice([0, 0, limit // 2, limit]),
            )
        )
    pairs = [(a, b) for a in skills for b in skills if a < b]
    related = [p for p in pairs if rng.random() < 0.12]
    first = [p for p in pairs if p not in related and rng.random() < 0.05]
    return Space(members, related, first)
