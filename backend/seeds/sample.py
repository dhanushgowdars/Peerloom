"""The sample space: 64 invented people, the same on every load.

Five people are written by hand to show situations that the product must handle. The rest
are generated from a fixed seed. Nobody here is real, and the email domain cannot exist.
"""

import random
import uuid
from datetime import UTC, datetime
from functools import lru_cache
from typing import Any

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.models import Availability, Event, Goal, Membership, MemberSkill, Space, User
from seeds.skills import SKILLS, load_skills, skill_id

SPACE_NAME = "Sample: Riverside Makers Club"
TIME_ZONE = "Asia/Kolkata"

_IDS = uuid.UUID("a3b1d0de-52c4-4a7b-8d52-7a1b9c2e4f60")
_LOADED_AT = datetime(2026, 1, 5, 9, 0, tzinfo=UTC)
SPACE_ID = uuid.uuid5(_IDS, "space")

# Situations written by hand:
#   Swap              Asha teaches SQL and wants Figma. Ben teaches Figma and wants SQL.
#   No teacher        Several people want 3D modelling. Nobody teaches it or anything related.
#   Related skill     Several people want Java. Nobody teaches it, but Dina teaches Kotlin.
#   Overloaded helper Chen is the only advanced Python teacher, for many learners, and can
#                     teach only two sessions a week.
NO_TEACHER = "3D modelling"
RELATED_ONLY = "Java"
RELATED_TEACHER_SKILL = "Kotlin"
POPULAR = "Python"

_FIRST_NAMES = [
    "Aarav",
    "Aisha",
    "Alba",
    "Amara",
    "Anders",
    "Anika",
    "Arjun",
    "Aylin",
    "Bao",
    "Bianca",
    "Carlos",
    "Chloe",
    "Daniel",
    "Divya",
    "Elif",
    "Emeka",
    "Farah",
    "Finn",
    "Gauri",
    "Hana",
    "Hugo",
    "Ibrahim",
    "Ines",
    "Isha",
    "Jamal",
    "Jia",
    "Kabir",
    "Kavya",
    "Kofi",
    "Lars",
    "Leila",
    "Lina",
    "Luca",
    "Maya",
    "Mei",
    "Milan",
    "Mira",
    "Nadia",
    "Nikhil",
    "Noor",
    "Omar",
    "Oskar",
    "Priya",
    "Rafael",
    "Rania",
    "Ravi",
    "Rosa",
    "Sana",
    "Sara",
    "Selin",
    "Tariq",
    "Tessa",
    "Tomas",
    "Uma",
    "Varun",
    "Yara",
    "Yusuf",
    "Zain",
    "Zoe",
]


def _id(*parts: object) -> uuid.UUID:
    return uuid.uuid5(_IDS, ":".join(map(str, parts)))


Slot = tuple[int, int, int]


def _person(
    name: str,
    *,
    teaches: dict[str, int] | None = None,
    learns: dict[str, tuple[int, int]] | None = None,
    goals: dict[str, str] | None = None,
    free: list[Slot] | None = None,
    weekly_limit: int = 3,
    role: str = "member",
) -> dict[str, Any]:
    return {
        "name": name,
        "teaches": teaches or {},
        "learns": learns or {},
        "goals": goals or {},
        "free": free or [],
        "weekly_limit": weekly_limit,
        "role": role,
    }


def _written() -> list[dict[str, Any]]:
    evening, late = 18 * 60, 21 * 60
    return [
        _person(
            "Asha",
            teaches={"SQL": 2},
            learns={"Figma": (0, 2), POPULAR: (1, 2)},
            goals={"Figma": "Design my own portfolio site"},
            free=[(1, evening, late), (3, evening, late), (5, 600, 780)],
        ),
        _person(
            "Ben",
            teaches={"Figma": 3, "Typography": 2},
            learns={"SQL": (0, 1)},
            goals={"SQL": "Query our club's survey results"},
            free=[(1, 1110, late), (3, evening, 1200)],
        ),
        _person(
            "Chen",
            teaches={POPULAR: 3, "Algorithms": 3},
            learns={"Public speaking": (1, 2)},
            free=[(day, evening, late) for day in range(5)],
            weekly_limit=2,
        ),
        _person(
            "Dina",
            teaches={RELATED_TEACHER_SKILL: 3},
            learns={NO_TEACHER: (0, 1)},
            free=[(2, evening, late), (6, 600, 720)],
        ),
        _person(
            "Olu",
            teaches={"Presenting": 3},
            learns={"Data visualisation": (1, 2)},
            free=[(0, evening, late)],
            role="organiser",
        ),
    ]


def _generated() -> list[dict[str, Any]]:
    # Only random() is used, because Python keeps its sequence the same between versions.
    rng = random.Random(20260105)

    def below(n: int) -> int:
        return int(rng.random() * n)

    ordinary = [
        name
        for names in SKILLS.values()
        for name in names
        if name not in {NO_TEACHER, RELATED_ONLY, RELATED_TEACHER_SKILL, POPULAR}
    ]
    people = []
    for index, first_name in enumerate(_FIRST_NAMES):
        choices = list(ordinary)
        picked = [choices.pop(below(len(choices))) for _ in range(4)]
        teaches = {name: 1 + below(3) for name in picked[: 1 + below(2)]}
        learns = {}
        for name in picked[2 : 3 + below(2)]:
            level = below(3)
            learns[name] = (level, level + 1 + below(3 - level))
        if index % 2 == 0:
            learns[POPULAR] = (0, 2)
        if index % 9 == 1:
            learns[NO_TEACHER] = (0, 1)
        if index % 9 == 3:
            learns[RELATED_ONLY] = (0, 2)
        days = list(range(7))
        free = []
        for _ in range(2 + below(3)):
            start = (8 + below(12)) * 60
            free.append((days.pop(below(len(days))), start, start + (1 + below(3)) * 60))
        wanted = next(iter(learns))
        people.append(
            _person(
                first_name,
                teaches=teaches,
                learns=learns,
                goals={wanted: f"Get comfortable with {wanted}"} if below(3) else {},
                free=sorted(free),
                weekly_limit=1 + below(4),
            )
        )
    return people


@lru_cache
def everyone() -> list[dict[str, Any]]:
    """The 64 people, in a fixed order. Guests get private copies of them, so do not change it."""
    return _written() + _generated()


def remove_sample(session: Session) -> None:
    """Delete the shared sample space and its accounts. Guests keep their private copies."""
    shared = Space.is_sample, Space.sandbox_id.is_(None)
    samples = select(Space.id).where(*shared).scalar_subquery()
    session.execute(delete(Event).where(Event.space_id.in_(samples)))
    session.execute(delete(Space).where(*shared))
    session.execute(delete(User).where(User.is_sample, User.sandbox_id.is_(None)))


def load_sample(session: Session) -> int:
    """Replace the sample space with a fresh copy, and return how many people are in it."""
    load_skills(session)
    remove_sample(session)
    stamp = {"created_at": _LOADED_AT, "updated_at": _LOADED_AT}
    session.add(Space(id=SPACE_ID, name=SPACE_NAME, time_zone=TIME_ZONE, is_sample=True, **stamp))
    session.flush()

    people = everyone()
    for number, person in enumerate(people):
        user_id, me = _id("user", number), _id("membership", number)
        session.add(
            User(
                id=user_id,
                display_name=person["name"],
                email=f"{number:02}.{person['name'].lower()}@sample.invalid",
                password_hash=None,
                time_zone=TIME_ZONE,
                is_sample=True,
                **stamp,
            )
        )
        session.flush()
        session.add(
            Membership(
                id=me,
                user_id=user_id,
                space_id=SPACE_ID,
                role=person["role"],
                status="active",
                weekly_limit=person["weekly_limit"],
                **stamp,
            )
        )
        session.flush()
        levels = [("teach", n, level, None) for n, level in person["teaches"].items()]
        levels += [("learn", n, now, then) for n, (now, then) in person["learns"].items()]
        session.add_all(
            MemberSkill(
                id=_id("skill", number, direction, name),
                membership_id=me,
                skill_id=skill_id(name),
                direction=direction,
                level=level,
                target_level=target,
                open_to_requests=True,
                **stamp,
            )
            for direction, name, level, target in levels
        )
        session.add_all(
            Goal(
                id=_id("goal", number, name),
                membership_id=me,
                skill_id=skill_id(name),
                text=text,
                status="active",
                **stamp,
            )
            for name, text in person["goals"].items()
        )
        session.add_all(
            Availability(
                id=_id("free", number, *slot),
                membership_id=me,
                weekday=slot[0],
                start_minute=slot[1],
                end_minute=slot[2],
                time_zone=TIME_ZONE,
                created_at=_LOADED_AT,
            )
            for slot in person["free"]
        )
    session.flush()
    return len(people)
