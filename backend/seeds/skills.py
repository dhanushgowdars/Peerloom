"""The shared skill list that every space starts with. Safe to load more than once."""

import uuid

from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.models import Skill, SkillLink
from seeds.institutions import load_institutions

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

# Added later. The sample and the benchmarks are made from the lists above, so those stay fixed.
MORE_SKILLS: dict[str, list[str]] = {
    "Programming": ["C", "Data structures", "Software engineering"],
    "Computer systems": ["Computer networks", "Databases", "Linux", "Operating systems"],
    "Data": ["Deep learning", "Natural language processing"],
    "Security": ["Cybersecurity", "Web security"],
    "Cloud": ["Cloud computing", "DevOps", "Docker"],
    "Devices": ["Embedded systems", "Internet of Things"],
}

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

# None of these is a new way from one of the first skills to another.
MORE_LINKS: list[tuple[str, str, str]] = [
    ("Algorithms", "Data structures", "related"),
    ("C", "C++", "related"),
    ("Databases", "SQL", "related"),
    ("Linux", "Operating systems", "related"),
    ("Cybersecurity", "Web security", "related"),
    ("Cloud computing", "DevOps", "related"),
    ("DevOps", "Docker", "related"),
    ("Embedded systems", "Internet of Things", "related"),
    ("Machine learning", "Deep learning", "needed_first"),
    ("Machine learning", "Natural language processing", "needed_first"),
    ("Linux", "Docker", "needed_first"),
    ("Computer networks", "Cybersecurity", "needed_first"),
    ("C", "Embedded systems", "needed_first"),
]


def skill_id(name: str) -> uuid.UUID:
    return uuid.uuid5(_IDS, name)


def load_skills(session: Session) -> None:
    """The skills, and the institutions that people choose from beside them."""
    session.execute(
        insert(Skill)
        .values(
            [
                {"id": skill_id(name), "space_id": None, "name": name, "area": area}
                for area, names in [*SKILLS.items(), *MORE_SKILLS.items()]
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
                for a, b, kind in LINKS + MORE_LINKS
            ]
        )
        .on_conflict_do_nothing()
    )
    load_institutions(session)
