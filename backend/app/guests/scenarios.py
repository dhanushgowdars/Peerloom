"""The six profiles that a guest can enter with. Everyone in them is invented.

Each scenario has two situations, A and B, and several people for each. The same number always
gives the same profile, so that a demonstration can be repeated.
"""

from dataclasses import dataclass
from functools import lru_cache
from importlib.resources import files

from app.guests.schemas import (
    GuestAbout,
    GuestGoal,
    GuestProfile,
    GuestSkill,
    ScenarioCode,
    ScenarioOut,
    SpokenIn,
)
from app.profiles.schemas import Slot
from app.schemas import SkillRef
from seeds.skills import skill_id

SCENARIOS: tuple[ScenarioOut, ...] = (
    ScenarioOut(
        code="beginner",
        title="Starting from zero",
        summary="You want to write your first program, and you have nothing to teach yet.",
    ),
    ScenarioOut(
        code="mentor",
        title="Looking for a mentor",
        summary="You know the basics well, and want someone more advanced to guide you.",
    ),
    ScenarioOut(
        code="exchange",
        title="Swapping skills",
        summary="You can teach something, and want to learn something in return.",
    ),
    ScenarioOut(
        code="two_beginners",
        title="Learning together",
        summary="You are new to a subject, and would like to study it with another beginner.",
    ),
    ScenarioOut(
        code="international",
        title="Studying across borders",
        summary="Your club has nobody free at your hours, so you look for someone abroad.",
    ),
    ScenarioOut(
        code="helper",
        title="Helping others",
        summary="You know your subject well, and would like to teach people who need it.",
    ),
)


@dataclass(frozen=True)
class Situation:
    """What stays the same for everyone in one half of a scenario."""

    partner: str  # Checked by a test for every week of a year
    names: tuple[str, ...]
    skills: tuple[tuple[str, int, int | None], ...]  # A target means that it is learned
    goals: tuple[str, ...]  # One of these, for the first skill that is learned
    week: tuple[tuple[int, str, str], ...]
    department: str
    semester: int
    together: bool = False
    zone: str | None = None
    languages: tuple[tuple[str, str], ...] = (("en", "comfortable"), ("hi", "fluent"))


SITUATIONS: dict[ScenarioCode, tuple[Situation, Situation]] = {
    "beginner": (
        Situation(
            partner="Chen",
            names=("Tara", "Aditi", "Rohan", "Sam"),
            skills=(("Python", 0, 2),),
            goals=(
                "Write my first program",
                "Make a small quiz game",
                "Follow the programming lectures without getting lost",
            ),
            week=((0, "19:00", "20:30"), (1, "19:00", "20:30"), (3, "19:00", "20:30")),
            department="cse",
            semester=1,
            together=True,
        ),
        Situation(
            partner="Jia",
            names=("Leo", "Nisha", "Alex", "Dev"),
            skills=(("JavaScript", 0, 1),),
            goals=(
                "Put a button on a page that does something",
                "Make my first web page react to a click",
                "Understand the code of our club's website",
            ),
            week=((2, "09:00", "11:00"), (6, "10:00", "12:00")),
            department="ise",
            semester=2,
            together=True,
        ),
    ),
    "mentor": (
        Situation(
            partner="Chen",
            names=("Ishaan", "Pooja", "Max", "Aruna"),
            skills=(("Algorithms", 2, 3), ("Git", 1, None)),
            goals=(
                "Prepare for interviews",
                "Solve harder contest problems",
                "Explain my solutions out loud",
            ),
            week=((2, "18:30", "21:00"), (5, "17:00", "18:00")),
            department="cse",
            semester=5,
        ),
        Situation(
            partner="Zain",
            names=("Riya", "Karthik", "Nora", "Imran"),
            skills=(("Statistics", 2, 3), ("Testing", 1, None)),
            goals=(
                "Analyse the data for my final project",
                "Choose the right test for my survey",
                "Read research papers with confidence",
            ),
            week=((5, "19:00", "21:00"),),
            department="data_science",
            semester=6,
        ),
    ),
    "exchange": (
        Situation(
            partner="Carlos",
            names=("Meera", "Vikram", "Elsa", "Joon"),
            skills=(("SQL", 0, 2), ("Python", 2, None)),
            goals=(
                "Store the results of my own program",
                "Answer questions from a real database",
                "Pass the database course",
            ),
            week=((2, "10:00", "12:00"), (5, "18:00", "20:00")),
            department="aiml",
            semester=4,
        ),
        Situation(
            partner="Jamal",
            names=("Dhruv", "Lena", "Sahana", "Ali"),
            skills=(("Linear algebra", 0, 2), ("React", 2, None)),
            goals=(
                "Understand the mathematics behind graphics",
                "Follow the first machine learning lectures",
                "Stop being afraid of matrices",
            ),
            week=((4, "14:00", "17:00"),),
            department="it",
            semester=5,
        ),
    ),
    "two_beginners": (
        Situation(
            partner="Yara",
            names=("Kai", "Ananya", "Robin", "Farhan"),
            skills=(("Machine learning", 0, 1),),
            goals=(
                "Train a small model and explain it",
                "Finish an introduction without giving up",
                "Know what people mean by a model",
            ),
            week=((2, "18:30", "20:30"), (6, "16:00", "18:00")),
            department="aiml",
            semester=3,
            together=True,
        ),
        Situation(
            partner="Nadia",
            names=("Mina", "Arnav", "Toni", "Deepa"),
            skills=(("React", 0, 2),),
            goals=(
                "Make a small app with a friend",
                "Finish one tutorial from start to end",
                "Show a working page at the club evening",
            ),
            week=((3, "18:00", "20:00"),),
            department="ise",
            semester=3,
            together=True,
        ),
    ),
    "international": (
        Situation(
            partner="Lukas",
            names=("Noah", "Priyanka", "Emma", "Omid"),
            skills=(("React", 1, 3), ("Python", 2, None)),
            goals=(
                "Rebuild my portfolio as a real app",
                "Join an open source project",
                "Understand how large front ends are put together",
            ),
            week=((1, "12:00", "14:00"), (5, "09:00", "12:00")),
            department="cse",
            semester=6,
            zone="America/Toronto",
            languages=(("en", "fluent"), ("fr", "conversational")),
        ),
        Situation(
            partner="Thiago",
            names=("Amelia", "Rahul", "Sofia", "Oliver"),
            skills=(("REST APIs", 1, 3), ("Machine learning", 2, None)),
            goals=(
                "Give my model an address that others can call",
                "Design an API that is easy to use",
                "Publish my project as a service",
            ),
            week=((5, "11:00", "16:00"),),
            department="data_science",
            semester=7,
            zone="Europe/London",
            languages=(("en", "fluent"), ("es", "conversational")),
        ),
    ),
    "helper": (
        Situation(
            partner="Ibrahim",
            names=("Elena", "Suresh", "Kim", "Fatima"),
            skills=(("Java", 3, None), ("Python", 3, None)),
            goals=(),
            week=((2, "18:00", "20:00"), (5, "16:00", "19:00")),
            department="mca",
            semester=4,
        ),
        Situation(
            partner="Mira",
            names=("Anil", "Greta", "Jyoti", "Tom"),
            skills=(("Testing", 3, None), ("C++", 3, None)),
            goals=(),
            week=((5, "18:00", "20:00"),),
            department="cse",
            semester=8,
        ),
    ),
}
INTERESTS = (
    ("web_apps", "open_source"),
    ("research", "data_stories"),
    ("games", "design"),
    ("security_games", "competitive"),
    ("mobile", "small_business"),
)
STYLES = (("videos", "exercises"), ("projects", "discussion"), ("reading", "exercises"))


def situation(scenario: ScenarioCode, variant: int) -> Situation:
    """Even numbers are situation A, and odd numbers are B."""
    return SITUATIONS[scenario][variant % 2]


def _ref(name: str) -> SkillRef:
    return SkillRef(id=skill_id(name), name=name)


# Not those of the people on the first page, who are in the guest's copy too.
DRAWINGS = (4, 6, 7, 8, 11, 14, 18, 19, 20, 21, 22, 23)


def make_profile(scenario: ScenarioCode, variant: int, time_zone: str) -> GuestProfile:
    s, turn = situation(scenario, variant), variant // 2
    place = list(SITUATIONS).index(scenario)
    zone = s.zone or time_zone
    country, city = place_of(zone)
    learned = [name for name, _, target in s.skills if target is not None]
    return GuestProfile(
        scenario=scenario,
        variant=variant,
        name=s.names[turn % len(s.names)],
        # Only a number that moves on. It has nothing to do with the name.
        portrait=f"peeps-{DRAWINGS[(variant * 5 + place) % len(DRAWINGS)]:02}",
        time_zone=zone,
        about=GuestAbout(
            department=s.department,
            semester=s.semester,
            country_code=country,
            city=city,
            languages=[SpokenIn(code=c, comfort=comfort) for c, comfort in s.languages],
            resource_language="en",
            interests=list(INTERESTS[variant % len(INTERESTS)]),
            study_styles=list(STYLES[variant % len(STYLES)]),
            meeting_preference="online",
        ),
        skills=[
            GuestSkill(
                skill=_ref(name),
                direction="teach" if target is None else "learn",
                level=level,
                target_level=target,
                study_together=s.together and target is not None,
            )
            for name, level, target in s.skills
        ],
        goals=[
            GuestGoal(text=s.goals[turn % len(s.goals)], skill=_ref(name)) for name in learned[:1]
        ],
        week=[Slot(weekday=day, start=start, end=end) for day, start, end in s.week],
    )


# --- Places -----------------------------------------------------------------------------


@lru_cache
def _countries() -> dict[str, str]:
    """The country of each time zone, from the table that comes with the time zones."""
    folder = files("tzdata") / "zoneinfo"
    found = {}
    for line in (folder / "zone.tab").read_text("utf-8").splitlines():
        if not line.startswith("#"):
            country, _, zone = line.split("\t")[:3]
            found[zone] = country
    # Browsers still use some old names, such as Asia/Calcutta.
    for line in (folder / "tzdata.zi").read_text("utf-8").splitlines():
        if line.startswith("L "):
            _, zone, old = line.split()
            if zone in found:
                found.setdefault(old, found[zone])
    return found


def place_of(time_zone: str) -> tuple[str | None, str | None]:
    """The country and main city of a time zone, or nothing for zones such as UTC."""
    country = _countries().get(time_zone)
    if country is None or "/" not in time_zone:
        return None, None
    if country == "IN":
        return country, "Bengaluru"  # India has one zone, named after one of its cities.
    return country, time_zone.rsplit("/", 1)[1].replace("_", " ")
