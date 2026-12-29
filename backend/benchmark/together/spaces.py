"""Invented spaces for learning together. The proportions are assumptions, not observations."""

import random
from uuid import UUID

from benchmark.spaces import POPULARITY, RELATED, SKILLS
from engine.model import Member, Space
from engine.together import About

# A small trial was seen before the thresholds were chosen, so these seeds were never used in it.
SEED = "t1-official"
Facts = dict[UUID, About]

# Entered by 85% of people: one to three of these, with these weights.
LANGUAGES = {"en": 45, "hi": 25, "kn": 10, "ta": 10, "te": 10, "de": 8, "es": 8, "fr": 8}
COMFORT = ["conversational", "comfortable", "fluent"]
INTERESTS = [f"interest-{n}" for n in range(12)]
DEPARTMENTS = ["cse", "ise", "aiml", "ece", "mca"]
COLLEGES = [UUID(int=n) for n in range(900, 903)]


def _some(rng: random.Random, weights: dict[UUID, float], count: int) -> list[UUID]:
    left, chosen = dict(weights), []
    for _ in range(count):
        chosen.append(rng.choices(list(left), list(left.values()))[0])
        del left[chosen[-1]]
    return chosen


def _languages(rng: random.Random) -> dict[str, str]:
    if rng.random() >= 0.85:
        return {}
    left, chosen = dict(LANGUAGES), {}
    for _ in range(rng.randint(1, 3)):
        code = rng.choices(list(left), list(left.values()))[0]
        chosen[code] = rng.choice(COMFORT)
        del left[code]
    return chosen


def make_space(size: int, number: int) -> tuple[Space, Facts]:
    """An ordinary space. Three in ten people are new to everything and teach nothing."""
    rng = random.Random(f"{SEED}-{size}-{number}")
    popular = dict(zip(SKILLS, POPULARITY, strict=True))
    members, facts = [], {}
    for _ in range(size):
        beginner = rng.random() < 0.3
        teaches = {}
        if not beginner:
            teaches = {s: rng.randint(1, 3) for s in _some(rng, popular, rng.randint(1, 3))}
        learns = {}
        others = {s: w for s, w in popular.items() if s not in teaches}
        for skill in _some(rng, others, rng.randint(1, 3)):
            level = 0 if beginner else rng.randint(0, 2)
            learns[skill] = (level, rng.randint(level + 1, 3))
        week = []
        if rng.random() < 0.85:
            for day in sorted(rng.sample(range(7), rng.randint(2, 5))):
                start = day * 1440 + rng.randint(16, 20) * 60
                week.append((start, start + rng.randint(1, 3) * 60))
        me = Member(
            id=UUID(int=rng.getrandbits(128)),
            teaches=teaches,
            closed=frozenset(s for s in teaches if rng.random() < 0.1),
            learns=learns,
            goals=frozenset(list(learns)[:1] if rng.random() < 0.7 else ()),
            week=tuple(week),
            weekly_limit=rng.randint(1, 5),
        )
        members.append(me)
        facts[me.id] = About(
            together=frozenset(learns) if rng.random() < 0.7 else frozenset(),
            languages=_languages(rng),
            interests=frozenset(rng.sample(INTERESTS, rng.randint(0, 4))),
            department=rng.choice(DEPARTMENTS) if rng.random() < 0.8 else None,
            institution=rng.choice(COLLEGES) if rng.random() < 0.8 else None,
        )
    return Space(members, RELATED), facts


def make_awkward_space(number: int, seed: str = SEED) -> tuple[Space, Facts]:
    """A small space full of edge cases, for checking rules rather than quality."""
    rng = random.Random(f"{seed}-rules-{number}")
    skills = [UUID(int=rng.getrandbits(128)) for _ in range(rng.randint(2, 7))]
    people = [UUID(int=rng.getrandbits(128)) for _ in range(rng.randint(1, 24))]
    members, facts = [], {}
    for id_ in people:
        teaches = {s: rng.randint(1, 3) for s in rng.sample(skills, rng.randint(0, 2))}
        learns = {}
        for s in rng.sample(skills, rng.randint(0, min(4, len(skills)))):
            level = rng.randint(0, 2)
            learns[s] = (level, rng.randint(level + 1, 3))
        week, at = [], rng.randint(0, 2000)
        for _ in range(rng.choice([0, 0, 2, 4, 6])):
            end = at + rng.choice([15, 30, 45, 120, 600])
            if end > 10080:
                break
            week.append((at, end))
            at = end + rng.randint(1, 2500)
        limit = rng.randint(1, 5)
        members.append(
            Member(
                id=id_,
                teaches=teaches,
                closed=frozenset(s for s in teaches if rng.random() < 0.15),
                learns=learns,
                goals=frozenset(s for s in skills if rng.random() < 0.3),
                week=tuple(week),
                weekly_limit=limit,
                sessions=rng.choice([0, 0, limit // 2, limit]),
            )
        )
        # Switching it on for a skill that is only taught, or already known, must do nothing.
        facts[id_] = About(
            together=frozenset(s for s in skills if rng.random() < 0.75),
            study_sessions=rng.choice([0, 0, 0, 1, 2, 3, 4]),
            languages={
                code: rng.choice(COMFORT)
                for code in rng.sample(sorted(LANGUAGES), rng.choice([0, 1, 1, 2, 3]))
            },
            interests=frozenset(rng.sample(INTERESTS[:5], rng.randint(0, 5))),
            department=rng.choice([None, *DEPARTMENTS[:2]]),
            institution=rng.choice([None, *COLLEGES[:2]]),
        )
        if rng.random() < 0.05:
            del facts[id_]  # Somebody about whom nothing is known
    pairs = [(a, b) for a in skills for b in skills if a < b and rng.random() < 0.15]
    return Space(members, pairs), facts
