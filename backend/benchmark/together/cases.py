"""The 20 written cases (threshold T7), as data. The tests play each one twice: with the engine
alone, and with real accounts through the API.

`expect` is the whole answer in order. The first person in a case is the one who asks.
"""

from dataclasses import dataclass, field
from datetime import date

Slot = tuple[int, str, str]  # Weekday from Monday as 0, start and end
WINTER, SUMMER = date(2027, 1, 11), date(2027, 7, 5)  # Mondays


@dataclass(frozen=True)
class Person:
    teaches: dict[str, int] = field(default_factory=dict)
    learns: dict[str, tuple[int, int]] = field(default_factory=dict)
    together: bool = False  # For everything they learn
    goals: tuple[str, ...] = ()
    free: tuple[Slot, ...] = ()
    zone: str = "UTC"
    limit: int = 3
    busy: int = 0  # Sessions that they teach in the coming days
    languages: dict[str, str] = field(default_factory=dict)
    department: str | None = None
    institution: str | None = None


@dataclass(frozen=True)
class Shown:
    name: str
    relationship: str = "mentor"
    related: bool = False
    exchange: bool = False
    says: tuple[str, ...] = ()  # Reasons and warnings that must be there
    never: tuple[str, ...] = ()
    times: tuple[Slot, ...] | None = None  # In the time zone of the person asking


@dataclass(frozen=True)
class Case:
    id: str
    title: str
    people: dict[str, Person]
    expect: tuple[Shown, ...]
    show: str = "any"
    gaps: tuple[str, ...] = ()
    week: date = WINTER


EVENING: tuple[Slot, ...] = ((1, "18:00", "20:00"),)
BEGINNER = Person(learns={"Java": (0, 2)}, together=True, free=EVENING)
MENTOR = ("teaches_skill", "related_skill", "level_above")
KANNADA = {"kn": "fluent"}
HOME = {"me": Person(learns={"Java": (0, 2)}, free=((0, "18:00", "20:00"),), zone="Asia/Kolkata")}
SUMMER_CLASH = Person(learns={"Java": (0, 2)}, free=((0, "17:30", "18:30"),), zone="Asia/Kolkata")
BERLIN = Person(teaches={"Java": 2}, free=((0, "13:00", "14:00"),), zone="Europe/Berlin")

CASES = [
    Case(
        "1",
        "A beginner and someone two levels above",
        {"me": Person(learns={"Java": (0, 2)}), "Ben": Person(teaches={"Java": 2})},
        (Shown("Ben", says=("teaches_skill", "level_above"), never=("both_learning",)),),
    ),
    Case(
        "2",
        "One teacher has a full week, another is free",
        {
            "me": Person(learns={"Java": (0, 2)}),
            "Ana": Person(teaches={"Java": 2}, limit=1, busy=1),
            "Ben": Person(teaches={"Java": 2}),
        },
        (Shown("Ben"),),
    ),
    Case(
        "3",
        "Java is wanted and only Kotlin is taught",
        {"me": Person(learns={"Java": (0, 2)}), "Dina": Person(teaches={"Kotlin": 3})},
        (Shown("Dina", related=True, says=("related_skill",), never=("teaches_skill",)),),
        gaps=("Java",),
    ),
    Case(
        "4",
        "Two beginners who both switched it on, and no teacher",
        {"me": BEGINNER, "Kai": BEGINNER},
        (
            Shown(
                "Kai",
                "together",
                says=("both_learning", "same_level", "same_target", "shared_time"),
                never=MENTOR,
            ),
        ),
        gaps=("Java",),
    ),
    Case(
        "5a",
        "Two beginners, and the other did not agree",
        {"me": BEGINNER, "Kai": Person(learns={"Java": (0, 2)}, free=EVENING)},
        (),
        gaps=("Java",),
    ),
    Case(
        "5b",
        "Two beginners, and the one who asks did not agree",
        {"me": Person(learns={"Java": (0, 2)}, free=EVENING), "Kai": BEGINNER},
        (),
        gaps=("Java",),
    ),
    Case(
        "6",
        "One level apart comes after the same level, even with more shared time",
        {
            "me": BEGINNER,
            "Near": Person(learns={"Java": (1, 2)}, together=True, free=EVENING),
            "Same": Person(learns={"Java": (0, 2)}, together=True),
        },
        (
            Shown("Same", "together", says=("same_level", "no_shared_time"), never=MENTOR),
            Shown("Near", "together", says=("near_level", "shared_time"), never=MENTOR),
        ),
        gaps=("Java",),
    ),
    Case(
        "7",
        "Two levels apart, both learning",
        {"me": BEGINNER, "Far": Person(learns={"Java": (2, 3)}, together=True)},
        (),
        gaps=("Java",),
    ),
    Case(
        "8",
        "Someone who can teach me and also learns it is shown once, as a helper",
        {
            "me": BEGINNER,
            "Lea": Person(teaches={"Java": 1}, learns={"Java": (1, 3)}, together=True),
        },
        (Shown("Lea", says=("teaches_skill",), never=("both_learning",)),),
    ),
    Case(
        "9",
        "SQL for Figma, and both have room",
        {
            "me": Person(teaches={"SQL": 2}, learns={"Figma": (0, 2)}),
            "Mo": Person(teaches={"Figma": 3}, learns={"SQL": (0, 1)}),
        },
        (Shown("Mo", exchange=True, says=("can_swap",)),),
        show="exchange",
    ),
    Case(
        "10a",
        "They teach mine, and I teach nothing that they want",
        {
            "me": Person(teaches={"Git": 2}, learns={"Figma": (0, 2)}),
            "Mo": Person(teaches={"Figma": 3}, learns={"SQL": (0, 1)}),
        },
        (Shown("Mo", never=("can_swap",)),),
    ),
    Case(
        "10b",
        "The same, asking only for exchanges",
        {
            "me": Person(teaches={"Git": 2}, learns={"Figma": (0, 2)}),
            "Mo": Person(teaches={"Figma": 3}, learns={"SQL": (0, 1)}),
        },
        (),
        show="exchange",
    ),
    Case(
        "11",
        "Two-way, but my own week is full",
        {
            "me": Person(teaches={"SQL": 2}, learns={"Figma": (0, 2)}, limit=1, busy=1),
            "Mo": Person(teaches={"Figma": 3}, learns={"SQL": (0, 1)}),
        },
        (),
        show="exchange",
    ),
    Case(
        "12",
        "Direct one way and only related the other way",
        {
            "me": Person(teaches={"SQL": 2}, learns={"Java": (0, 2)}),
            "Mo": Person(teaches={"Kotlin": 3}, learns={"SQL": (0, 1)}),
        },
        (Shown("Mo", related=True),),
        gaps=("Java",),
    ),
    Case(
        "13a",
        "An evening in Kolkata and an afternoon in Berlin, seen from Kolkata",
        {
            **HOME,
            "Lukas": Person(
                teaches={"Java": 2}, free=((0, "13:00", "15:00"),), zone="Europe/Berlin"
            ),
        },
        (Shown("Lukas", times=((0, "18:00", "19:30"),)),),
    ),
    Case(
        "13b",
        "The same, seen from Berlin",
        {
            "me": Person(
                learns={"Java": (0, 2)}, free=((0, "13:00", "15:00"),), zone="Europe/Berlin"
            ),
            "Asha": Person(teaches={"Java": 2}, free=((0, "18:00", "20:00"),), zone="Asia/Kolkata"),
        },
        (Shown("Asha", times=((0, "13:30", "15:00"),)),),
    ),
    Case(
        "14",
        "The same local hours, which never overlap",
        {
            **HOME,
            "Noah": Person(
                teaches={"Java": 2}, free=((0, "18:00", "20:00"),), zone="America/Toronto"
            ),
        },
        (Shown("Noah", says=("no_shared_time",), times=()),),
    ),
    Case(
        "15a",
        "An overlap in winter",
        {"me": SUMMER_CLASH, "Lukas": BERLIN},
        (Shown("Lukas", times=((0, "17:30", "18:30"),)),),
    ),
    Case(
        "15b",
        "The same people after the clock changed in Berlin",
        {"me": SUMMER_CLASH, "Lukas": BERLIN},
        (Shown("Lukas", says=("no_shared_time",), times=()),),
        week=SUMMER,
    ),
    Case(
        "16a",
        "The best helper has no language in common",
        {
            "me": Person(learns={"Java": (0, 2)}, free=EVENING, languages=KANNADA),
            "Ana": Person(teaches={"Java": 2}, free=EVENING, languages={"de": "fluent"}),
            "Bo": Person(teaches={"Java": 2}, languages={"kn": "comfortable"}),
        },
        (
            Shown("Bo", says=("shared_language",)),
            Shown("Ana", says=("no_shared_language",), never=("shared_language",)),
        ),
    ),
    Case(
        "16b",
        "The best partner has no language in common, and one is only conversational",
        {
            "me": Person(learns={"Java": (0, 2)}, together=True, free=EVENING, languages=KANNADA),
            "Ana": Person(
                learns={"Java": (0, 2)}, together=True, free=EVENING, languages={"de": "fluent"}
            ),
            "Bo": Person(
                learns={"Java": (1, 3)}, together=True, languages={"kn": "conversational"}
            ),
        },
        (
            Shown("Bo", "together", says=("partly_shared_language",), never=("shared_language",)),
            Shown("Ana", "together", says=("no_shared_language",)),
        ),
        gaps=("Java",),
    ),
    Case(
        "17",
        "One person entered no language, and is not lowered for it",
        {
            "me": Person(learns={"Java": (0, 2)}, free=EVENING, languages=KANNADA),
            "Ana": Person(teaches={"Java": 2}, free=EVENING),
            "Bo": Person(teaches={"Java": 2}, languages=KANNADA),
        },
        (
            Shown("Ana", says=("language_not_listed",), never=("no_shared_language",)),
            Shown("Bo", says=("shared_language",)),
        ),
    ),
    Case(
        "18",
        "Teaching French is not the same as saying that you speak it",
        {
            "me": Person(learns={"French": (0, 2)}, languages={"fr": "fluent"}),
            "Eva": Person(teaches={"French": 3}),
        },
        (
            Shown(
                "Eva",
                says=("language_not_listed",),
                never=("shared_language", "partly_shared_language"),
            ),
        ),
    ),
    # Choosing how far to search belongs to discovery beyond a community. Here it is only
    # checked that an empty department neither hides people from the college nor is claimed.
    Case(
        "19",
        "Nobody from my department, and two from my college",
        {
            "me": Person(learns={"Java": (0, 2)}, department="cse", institution="Example College"),
            "Ana": Person(teaches={"Java": 2}, department="ece", institution="Example College"),
            "Bo": Person(teaches={"Java": 3}, limit=4, institution="Example College"),
        },
        (
            Shown("Ana", says=("same_institution",), never=("same_department",)),
            Shown("Bo", says=("same_institution",), never=("same_department",)),
        ),
    ),
    Case(
        "20",
        "Nobody entered anything new, so this is the answer of version 1",
        {
            "me": Person(
                teaches={"SQL": 2}, learns={"Java": (0, 2)}, goals=("Java",), free=EVENING
            ),
            "Ana": Person(teaches={"Java": 3}, free=EVENING),
            "Bo": Person(teaches={"Java": 2}, learns={"SQL": (0, 1)}, free=EVENING),
        },
        (
            Shown("Bo", exchange=True, says=("can_swap", "serves_goal")),
            Shown("Ana", never=("can_swap",)),
        ),
    ),
]
