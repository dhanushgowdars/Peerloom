"""The shared skill list that every space starts with. Safe to load more than once."""

import uuid

from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.models import Skill, SkillLink

_IDS = uuid.UUID("6f0b7c52-3c1e-4c57-9f5e-0c6d6a1f2b10")

SKILLS: dict[str, list[str]] = {
    "Programming": [
        "Algorithms", "C++", "Git", "Java", "Kotlin", "Python", "Rust", "Testing",
    ],
    "Web": ["Accessibility", "CSS", "JavaScript", "React", "REST APIs"],
    "Data": ["Data visualisation", "Excel", "Machine learning", "Pandas", "SQL", "Statistics"],
    "Design": ["3D modelling", "Figma", "Illustration", "Sketch", "Typography", "User research"],
    "Media": ["Audio production", "Photography", "Video editing"],
    "Communication": ["Academic writing", "Presenting", "Public speaking"],
    "Languages": ["French", "German", "Hindi", "Japanese", "Spanish"],
    "Mathematics": ["Calculus", "Linear algebra"],
}  # fmt: skip

LINKS: list[tuple[str, str, str]] = [
    ("Java", "Kotlin", "related"),
    ("Figma", "Sketch", "related"),
    ("Illustration", "Typography", "related"),
    ("Photography", "Video editing", "related"),
    ("Presenting", "Public speaking", "related"),
    ("Data visualisation", "Statistics", "related"),
    ("French", "Spanish", "related"),
    ("JavaScript", "React", "needed_first"),
    ("CSS", "Accessibility", "needed_first"),
    ("Python", "Pandas", "needed_first"),
    ("Statistics", "Machine learning", "needed_first"),
    ("Linear algebra", "Machine learning", "needed_first"),
]


def skill_id(name: str) -> uuid.UUID:
    return uuid.uuid5(_IDS, name)


def load_skills(session: Session) -> None:
    session.execute(
        insert(Skill)
        .values(
            [
                {"id": skill_id(name), "space_id": None, "name": name, "area": area}
                for area, names in SKILLS.items()
                for name in names
            ]
        )
        .on_conflict_do_nothing()
    )
    session.execute(
        insert(SkillLink)
        .values(
            [
                {
                    "id": uuid.uuid5(_IDS, f"{a}>{b}:{kind}"),
                    "skill_a_id": skill_id(a),
                    "skill_b_id": skill_id(b),
                    "kind": kind,
                }
                for a, b, kind in LINKS
            ]
        )
        .on_conflict_do_nothing()
    )
