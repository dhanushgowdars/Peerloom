"""One guest's private copy of the sample, written fresh for the moment when they enter.

The club is the shared sample again, with new identifiers, some studies and languages, and a
recent past. Around it are invented people who are not in the club, so that there is someone to
find beyond it. Every row belongs to one sandbox, and everyone in it is invented.
"""

import json
import uuid
from collections.abc import Iterable, Iterator, Sequence
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, time, timedelta
from functools import lru_cache
from typing import Any
from zoneinfo import ZoneInfo

from sqlalchemy import Text, cast, func, insert, literal_column, select
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Session

from app.guests.scenarios import place_of, situation
from app.guests.schemas import GuestProfile
from app.models import Base, Institution, Resource, ResourceMark
from engine.week import dated_windows
from seeds.sample import SPACE_NAME, TIME_ZONE, everyone
from seeds.skills import skill_id

Slots = Sequence[tuple[int, int, int]]
JOINED = timedelta(days=60)
SETTLED_AFTER = timedelta(hours=2)
# How many days ago the guest wrote something down. Eight days apart is too long to forgive, so
# this is a longest streak of nine days and one of five that is still going.
LOGGED = (*range(17, 26), *range(1, 6))

# The parts of a day that discovery uses: name, first and last hour
PARTS = (("morning", 6, 12), ("afternoon", 12, 17), ("evening", 17, 22), ("night", 22, 24))


# --- People who are not in the club -----------------------------------------------------


ON_THE_FIRST_PAGE = {
    "Asha": 1, "Ben": 2, "Chen": 3, "Olu": 5, "Dina": 9, "Lina": 10, "Kai": 12,
    "Yara": 13, "Yusuf": 15, "Lukas": 16, "Sara": 17, "Noah": 24,
}  # fmt: skip

# Religious dress says something about a person, so a number must not hand it out.
SHOWS_A_BELIEF = {"peeps-06", "peeps-10"}


@dataclass(frozen=True)
class Stranger:
    name: str
    zone: str | None  # Empty for someone near the guest's club
    city: str | None
    teaches: tuple[tuple[str, int], ...]
    learns: tuple[tuple[str, int, int], ...]
    languages: tuple[tuple[str, str], ...]
    free: tuple[tuple[int, int, int], ...]  # Weekday, first and last hour
    department: str
    semester: int
    interests: tuple[str, ...]


STRANGERS = (
    Stranger(
        "Lukas", "Europe/Berlin", "Berlin", (("React", 3),), (("Python", 0, 2),),
        (("de", "fluent"), ("en", "comfortable")), ((1, 17, 20), (5, 14, 18)),
        "cse", 6, ("web_apps", "open_source"),
    ),
    Stranger(
        "Thiago", "America/Sao_Paulo", "São Paulo", (("JavaScript", 3), ("REST APIs", 3)),
        (("Machine learning", 1, 2),), (("pt", "fluent"), ("en", "comfortable")),
        ((2, 18, 21), (5, 9, 12)), "it", 7, ("small_business", "research"),
    ),
    Stranger(
        "Naledi", "Africa/Johannesburg", "Johannesburg", (("Git", 3), ("REST APIs", 2)),
        (("Statistics", 1, 2),), (("en", "fluent"), ("zu", "fluent")),
        ((0, 18, 20), (3, 18, 20)), "data_science", 5, ("data_stories", "open_source"),
    ),
    Stranger(
        "Haruto", "Asia/Tokyo", "Tokyo", (("Machine learning", 3), ("Statistics", 2)),
        (("Presenting", 0, 2),), (("ja", "fluent"), ("en", "conversational")),
        ((2, 20, 22), (6, 9, 12)), "aiml", 8, ("research", "robotics"),
    ),
    Stranger(
        "Camila", "America/Argentina/Buenos_Aires", "Buenos Aires", (("SQL", 3), ("Excel", 3)),
        (("Machine learning", 0, 1),), (("es", "fluent"), ("en", "comfortable")),
        ((1, 19, 21), (6, 10, 13)), "data_science", 4, ("data_stories", "design"),
    ),
    Stranger(
        "Linh", "Asia/Ho_Chi_Minh", "Hanoi", (("C++", 3), ("React", 2)), (("Algorithms", 2, 3),),
        (("vi", "fluent"), ("en", "comfortable")), ((2, 19, 22), (5, 15, 18)),
        "cse", 5, ("competitive", "games"),
    ),
    Stranger(
        "Mateo", "America/Mexico_City", "Mexico City", (("Java", 3), ("REST APIs", 2)),
        (("Testing", 1, 3),), (("es", "fluent"), ("en", "comfortable")),
        ((3, 9, 12), (5, 8, 11)), "ise", 7, ("mobile", "small_business"),
    ),
    Stranger(
        "Freya", "Europe/Copenhagen", "Copenhagen", (("Figma", 3), ("React", 2)),
        (("JavaScript", 0, 1),),
        (("da", "fluent"), ("en", "fluent")), ((2, 16, 19), (6, 11, 14)),
        "other", 3, ("design", "web_apps"),
    ),
    Stranger(
        "Sloane", None, "near", (("Linear algebra", 2),), (("Python", 0, 1),),
        (("en", "fluent"),), ((1, 18, 21), (6, 15, 18)), "ece", 2, ("robotics", "research"),
    ),
    Stranger(
        "Marlow", None, None, (("Photography", 2),), (("Machine learning", 0, 2),),
        (("en", "comfortable"), ("hi", "comfortable")), ((3, 18, 20), (5, 10, 12)),
        "bca", 4, ("research", "web_apps"),
    ),
)  # fmt: skip


# --- What the club's people say about themselves ----------------------------------------

DEPARTMENTS = (
    "cse", "ise", "aiml", "cse", "data_science", "ece", "it", "cyber", "mca", "cse", "bca",
)  # fmt: skip
INTERESTS = (
    ("web_apps", "design"),
    ("research", "data_stories"),
    ("games", "writing"),
    ("open_source", "security_games"),
    ("mobile", "small_business"),
    ("robotics", "competitive"),
    ("data_stories", "climate"),
)
STYLES = (("videos",), ("exercises", "projects"), ("reading", "discussion"), ("projects",))
# Handed out by number, never by name. An empty one says that nothing was entered.
LANGUAGES: tuple[tuple[tuple[str, str], ...], ...] = (
    (("en", "fluent"), ("kn", "fluent")),
    (("en", "comfortable"), ("hi", "fluent")),
    (("en", "comfortable"), ("ta", "comfortable")),
    (("en", "fluent"),),
    (("en", "conversational"), ("te", "fluent")),
    (("en", "comfortable"), ("es", "conversational"), ("hi", "comfortable")),
    (),
    (("en", "fluent"), ("fr", "conversational")),
    (("mr", "fluent"), ("hi", "comfortable")),
)
NEARBY = {"IN": ("Bengaluru", "Mysuru", "Bengaluru", "Mangaluru", "Hubballi")}


@lru_cache
def partners() -> frozenset[str]:
    """People whom a scenario is about. Nothing in the past may fill their week."""
    from app.guests.scenarios import SITUATIONS

    return frozenset(s.partner for pair in SITUATIONS.values() for s in pair)


def _learns_together(number: int, name: str, skill: str) -> bool:
    """Most people would. For the skills that the scenarios use, everyone would."""
    shared = {"3D modelling", "JavaScript", "Machine learning"}
    return name in partners() or skill in shared or number % 3 != 0


# --- A recent past ----------------------------------------------------------------------

# Sessions of this week between members who joined the leaderboard: teacher, learner and skill
THIS_WEEK = (
    ("Chloe", "Ben", "SQL"),
    ("Farah", "Yusuf", "User research"),
    ("Luca", "Emeka", "Excel"),
    ("Tariq", "Kofi", "Linear algebra"),
    ("Emeka", "Lina", "Presenting"),
    ("Mei", "Lars", "Rust"),
    ("Priya", "Bao", "Excel"),
)
# What a guest learned from others: the skill, a plan and a note
LESSONS = (
    ("Academic writing", "How to structure a short report", "Say the answer first, then why."),
    ("Presenting", "Practise a five-minute talk", "One idea on each slide."),
    ("Excel", "Formulas and a first chart", "Name the columns before anything else."),
    ("Git", "Commits, branches and undoing a mistake", None),
    ("SQL", "Reading a table with SELECT and WHERE", None),
    ("Typography", "Choosing two typefaces that fit", None),
    ("Photography", "Light and composition for project photos", None),
    ("Public speaking", "Speaking slowly, and pausing", None),
)
# What the guest did, by scenario: two finished sessions, one to confirm, one still to come.
# If someone changed their profile so that a part no longer fits, they were taught instead.
PLANS: dict[str, tuple[str, str, str, str]] = {
    "beginner": ("learn", "together", "learn", "learn"),
    "mentor": ("teach", "learn", "learn", "learn"),
    "exchange": ("teach", "learn", "learn", "teach"),
    "two_beginners": ("learn", "together", "learn", "learn"),
    "international": ("teach", "learn", "learn", "teach"),
    "helper": ("teach", "teach", "teach", "teach"),
}
LOG_NOTES = (
    "Read one chapter and took notes",
    "Worked through some short exercises",
    "Watched an introduction, then tried it myself",
    "Went over my notes from last time",
)


@dataclass(frozen=True)
class Someone:
    """One person in this copy."""

    name: str
    user_id: uuid.UUID
    member_id: uuid.UUID
    zone: str
    portrait: str | None = None
    teaches: dict[str, int] = field(default_factory=dict)
    learns: dict[str, tuple[int, int]] = field(default_factory=dict)
    free: Slots = ()
    weekly_limit: int = 3


# --- Making the copy --------------------------------------------------------------------

# Parents come before the rows that point to them.
ORDER = (
    "spaces", "users", "memberships", "learner_profiles", "member_skills", "goals", "availability",
    "discovery_profiles", "discovery_skills", "requests", "sessions", "seats", "bookings",
    "reflections", "events", "learning_log", "xp_events", "notifications",
)  # fmt: skip


def space_id_of(sandbox_id: uuid.UUID) -> uuid.UUID:
    return uuid.uuid5(sandbox_id, "space")


def minutes(clock: str) -> int:
    hour, minute = clock.split(":")
    return int(hour) * 60 + int(minute)


def week_from(times: list[str]) -> list[tuple[int, int, int]]:
    """The other way round: whole parts of the day, as minutes."""
    hours = {part: (first * 60, last * 60) for part, first, last in PARTS}
    return [(int(day), *hours[part]) for day, part in (time.split("_") for time in times)]


def usual_times(slots: Slots) -> list[str]:
    """The parts of a week in which someone is free for at least an hour."""
    return [
        f"{day}_{part}"
        for day in range(7)
        for part, first, last in PARTS
        if sum(
            max(0, min(end, last * 60) - max(start, first * 60))
            for weekday, start, end in slots
            if weekday == day
        )
        >= 60
    ]


class Copy:
    """Collects every row first, so that PostgreSQL gets one statement for each table."""

    def __init__(self, sandbox_id: uuid.UUID, guest: GuestProfile, now: datetime) -> None:
        self.sandbox_id, self.guest, self.now = sandbox_id, guest, now
        self.rows: dict[str, list[dict[str, Any]]] = {name: [] for name in ORDER}
        self.space_id = space_id_of(sandbox_id)
        # The club lives in the visitor's own time zone, because an Indian evening would be
        # morning elsewhere. Only the international scenario is about different zones.
        abroad = guest.scenario == "international"
        self.zone = TIME_ZONE if abroad else guest.time_zone
        self.situation = situation(guest.scenario, guest.variant)
        self.week: Slots = [(s.weekday, minutes(s.start), minutes(s.end)) for s in guest.week]
        self.used = set(partners())
        self.turn = -1
        self.me = Someone(
            guest.name,
            self.id("user", "guest"),
            self.id("member", "guest"),
            guest.time_zone,
            free=self.week,
            teaches={s.skill.name: s.level for s in guest.skills if s.direction == "teach"},
        )
        self.club: dict[str, Someone] = {}
        self.strangers: dict[str, Someone] = {}

    def id(self, *parts: object) -> uuid.UUID:
        return uuid.uuid5(self.sandbox_id, ":".join(map(str, parts)))

    def add(self, table: str, **values: Any) -> None:
        self.rows[table].append(values)

    def save(self, session: Session) -> None:
        for name in ORDER:
            rows = self.rows[name]
            if not rows:
                continue
            table = Base.metadata.tables[name]
            columns = list(rows[0])
            content = json.dumps(rows, default=str)
            records = func.jsonb_populate_recordset(
                literal_column(f"NULL::{name}"), cast(cast(content, Text), JSONB)
            ).table_valued(*columns)
            session.execute(insert(table).from_select(columns, select(*records.c)))
            rows.clear()

    # --- People ---

    def add_person(self, who: Someone, seen: datetime) -> None:
        self.add(
            "users",
            id=who.user_id,
            display_name=who.name,
            email=f"{who.user_id}@guest.invalid",
            time_zone=who.zone,
            portrait=who.portrait,
            is_sample=True,
            sandbox_id=self.sandbox_id,
            created_at=seen,
            updated_at=seen,
        )

    def add_member(self, who: Someone, role: str, prefers: str | None, board: bool) -> None:
        seen = self.now - JOINED
        self.add(
            "memberships",
            id=who.member_id,
            user_id=who.user_id,
            space_id=self.space_id,
            role=role,
            status="active",
            weekly_limit=who.weekly_limit,
            preferred_relationship=prefers,
            on_leaderboard=board,
            created_at=seen,
            updated_at=seen,
        )

    def add_studies(self, who: Someone, **values: Any) -> None:
        usual: dict[str, Any] = {
            "institution_id": None, "department": None, "semester": None, "country_code": None,
            "city": None, "languages": [], "resource_language": None, "interests": [],
            "study_styles": [], "meeting_preference": None, "only_shared_language": False,
            "show_in_communities": True,
        }  # fmt: skip
        self.add(
            "learner_profiles",
            user_id=who.user_id,
            **{**usual, **values},
            updated_at=self.now - JOINED,
        )

    def add_discovery(
        self,
        who: Someone,
        times: list[str],
        skills: Iterable[tuple[uuid.UUID, str, int, int | None, bool]],
        show_studies: bool,
    ) -> None:
        self.add(
            "discovery_profiles",
            user_id=who.user_id,
            public_id=self.id("public", who.user_id),
            public_name=who.name,
            show_languages=True,
            show_country=True,
            show_city=True,
            show_institution=False,
            show_department=show_studies,
            usual_times=times,
            created_at=self.now - JOINED,
            updated_at=self.now - JOINED,
        )
        for skill, direction, level, target, together in skills:
            self.add(
                "discovery_skills",
                id=self.id("published", who.user_id, direction, skill),
                user_id=who.user_id,
                skill_id=skill,
                direction=direction,
                level=level,
                target_level=target,
                study_together=together,
                created_at=self.now - JOINED,
            )

    def make_club(self) -> None:
        seen = self.now - JOINED
        self.add(
            "spaces",
            id=self.space_id,
            name=SPACE_NAME,
            time_zone=self.zone,
            is_sample=True,
            kind="group",
            sandbox_id=self.sandbox_id,
            created_at=seen,
            updated_at=seen,
        )
        country, main_city = place_of(self.zone)
        cities = NEARBY.get(country or "", (main_city,))
        joined = {name for teacher, learner, _ in THIS_WEEK for name in (teacher, learner)}
        for number, person in enumerate(everyone()):
            name = person["name"]
            who = Someone(
                name,
                self.id("user", number),
                self.id("member", number),
                self.zone,
                self._portrait(number, name),
                person["teaches"],
                person["learns"],
                person["free"],
                person["weekly_limit"],
            )
            self.club[name] = who
            self.add_person(who, seen)
            self.add_member(who, person["role"], None, name in joined)
            known = name in partners()
            self.add_studies(
                who,
                department=DEPARTMENTS[number % len(DEPARTMENTS)],
                semester=1 + number * 5 % 8,
                country_code=country,
                city=cities[number % len(cities)] if known or number % 4 else None,
                # A guest should not meet a language problem in the first minute.
                languages=[
                    {"code": code, "comfort": comfort}
                    for code, comfort in LANGUAGES[number % 4 if known else number % len(LANGUAGES)]
                ],
                resource_language="en",
                interests=list(INTERESTS[number % len(INTERESTS)]),
                study_styles=list(STYLES[number % len(STYLES)]),
                meeting_preference=("online", "in_person", None)[number % 3],
            )
            levels: list[tuple[str, str, int, int | None]] = [
                ("teach", n, level, None) for n, level in who.teaches.items()
            ]
            levels += [("learn", n, level, target) for n, (level, target) in who.learns.items()]
            for direction, skill, level, target in levels:
                self.add(
                    "member_skills",
                    id=self.id("skill", number, direction, skill),
                    membership_id=who.member_id,
                    skill_id=skill_id(skill),
                    direction=direction,
                    level=level,
                    target_level=target,
                    open_to_requests=True,
                    study_together=direction == "learn" and _learns_together(number, name, skill),
                    created_at=seen,
                    updated_at=seen,
                )
            for skill, wish in person["goals"].items():
                self.add(
                    "goals",
                    id=self.id("goal", number, skill),
                    membership_id=who.member_id,
                    skill_id=skill_id(skill),
                    text=wish,
                    status="active",
                    created_at=seen,
                    updated_at=seen,
                )
            for weekday, start, end in who.free:
                self.add(
                    "availability",
                    id=self.id("free", number, weekday, start),
                    membership_id=who.member_id,
                    weekday=weekday,
                    start_minute=start,
                    end_minute=end,
                    time_zone=self.zone,
                    created_at=seen,
                )

    def _portrait(self, number: int, name: str) -> str | None:
        """By number only. One in four shows initials, and nobody named looks like the guest."""
        if number % 4 == 0 and name not in partners() and name not in ON_THE_FIRST_PAGE:
            return None
        # The first page shows these people too: frontend/src/screens/landing/people.ts
        drawing = ON_THE_FIRST_PAGE.get(name, number * 7 + 1) - 1
        while (shown := f"peeps-{drawing % 24 + 1:02}") == self.guest.portrait or (
            shown in SHOWS_A_BELIEF and name not in ON_THE_FIRST_PAGE
        ):
            drawing += 1
        return shown

    def make_strangers(self) -> None:
        near_country, near_city = place_of(self.guest.time_zone)
        for number, person in enumerate(STRANGERS):
            zone = person.zone or self.guest.time_zone
            who = Someone(
                person.name,
                self.id("user", person.name),
                self.id("member", person.name),
                zone,
                self._portrait(65 + number * 4, person.name),
            )
            self.strangers[person.name] = who
            self.add_person(who, self.now - JOINED)
            country = place_of(zone)[0] if person.zone else near_country
            self.add_studies(
                who,
                department=person.department,
                semester=person.semester,
                country_code=country,
                city=near_city if person.city == "near" else person.city,
                languages=[{"code": c, "comfort": comfort} for c, comfort in person.languages],
                resource_language="en",
                interests=list(person.interests),
                study_styles=list(STYLES[number % len(STYLES)]),
                meeting_preference="online",
            )
            skills = [(skill_id(n), "teach", level, None, False) for n, level in person.teaches]
            skills_wanted = [
                (skill_id(n), "learn", level, target, level == 0)
                for n, level, target in person.learns
            ]
            slots = [(day, first * 60, last * 60) for day, first, last in person.free]
            self.add_discovery(who, usual_times(slots), [*skills, *skills_wanted], True)

    def make_guest(self, institution_id: uuid.UUID | None) -> None:
        g = self.guest
        seen = self.now - JOINED
        self.me = Someone(
            g.name, self.me.user_id, self.me.member_id, g.time_zone, g.portrait,
            self.me.teaches, {}, self.week,
        )  # fmt: skip
        self.add_person(self.me, seen)
        prefers = {
            "mentor": "mentor", "exchange": "exchange", "two_beginners": "together",
        }.get(g.scenario)  # fmt: skip
        self.add_member(self.me, "member", prefers, False)
        self.add_studies(
            self.me,
            institution_id=institution_id,
            **g.about.model_dump(exclude={"institution_name"}),
        )

    # --- What happened before the guest came ---

    def _day(self, away: int) -> date:
        """The guest's own date, some days from now."""
        return self.now.astimezone(ZoneInfo(self.me.zone)).date() + timedelta(days=away)

    def _at(self, day: date, hour: int) -> datetime:
        return datetime.combine(day, time(hour), ZoneInfo(self.me.zone)).astimezone(UTC)

    def _quiet_hour(self, day: date) -> datetime:
        """A time that leaves the guest's free hours open for the first request."""
        busy = [(a, b) for weekday, a, b in self.week if weekday == day.weekday()]
        for hour in (17, 12, 16, 20, 9, 8, 21, 7):
            if all(b <= hour * 60 or a >= (hour + 1) * 60 for a, b in busy):
                return self._at(day, hour)
        return self._at(day, 17)

    def _pick(self, people: Iterable[Someone]) -> Someone | None:
        """Someone new each time, so that nobody is in two places at once."""
        found = next((who for who in people if who.name not in self.used), None)
        if found:
            self.used.add(found.name)
        return found

    def _taught(self) -> list[tuple[str, int]]:
        """What the guest can teach, starting with another one each time."""
        skills = list(self.me.teaches.items())
        self.turn += 1
        start = self.turn % len(skills) if skills else 0
        return skills[start:] + skills[:start]

    def _learners_of(self, skill: str, level: int) -> Iterator[Someone]:
        return (p for p in self.club.values() if p.learns.get(skill, (level, 0))[0] < level)

    def _event(self, type_: str, actor: Someone, subject: uuid.UUID, at: datetime) -> None:
        self.add(
            "events",
            id=self.id("event", type_, subject, actor.user_id),
            space_id=self.space_id,
            actor_id=actor.user_id,
            type=type_,
            subject_id=subject,
            created_at=at,
        )

    def _ask(
        self,
        label: str,
        sender: Someone,
        recipient: Someone,
        teacher: Someone,
        skill: str,
        starts_at: datetime,
        asked_at: datetime,
        status: str,
        answered_at: datetime | None,
        *,
        kind: str = "teach",
        message: str | None = None,
        previous: uuid.UUID | None = None,
    ) -> uuid.UUID:
        id_ = self.id("request", label)
        self.add(
            "requests",
            id=id_,
            space_id=self.space_id,
            sender_id=sender.member_id,
            recipient_id=recipient.member_id,
            teacher_id=teacher.member_id,
            skill_id=skill_id(skill),
            starts_at=starts_at,
            ends_at=starts_at + timedelta(hours=1),
            expires_at=min(starts_at, asked_at + timedelta(hours=72)),
            message=message,
            kind=kind,
            status=status,
            previous_id=previous,
            created_at=asked_at,
            updated_at=answered_at or asked_at,
        )
        self._event("request.sent", sender, id_, asked_at)
        if answered_at:
            self._event(f"request.{status}", recipient, id_, answered_at)
        return id_

    def _book(
        self,
        label: str,
        teacher: Someone,
        learner: Someone,
        skill: str,
        starts_at: datetime,
        *,
        kind: str = "teach",
        agenda: str | None = None,
        notes: str | None = None,
        confirmed_by: Sequence[Someone] = (),
        settled_at: datetime | None = None,
    ) -> tuple[uuid.UUID, uuid.UUID, datetime]:
        """An accepted request, its session, and what each of the two said afterwards."""
        ends_at = starts_at + timedelta(hours=1)
        asked_at = min(starts_at - timedelta(days=2), self.now - timedelta(days=1))
        agreed_at = asked_at + timedelta(hours=3)
        request = self._ask(
            label, learner, teacher, teacher, skill, starts_at, asked_at, "accepted", agreed_at,
            kind=kind,
        )  # fmt: skip
        id_ = self.id("session", label)
        done = len(confirmed_by) == 2
        settled_at = settled_at or starts_at + SETTLED_AFTER
        self.add(
            "sessions",
            id=id_,
            space_id=self.space_id,
            teacher_id=teacher.member_id,
            skill_id=skill_id(skill),
            request_id=request,
            starts_at=starts_at,
            ends_at=ends_at,
            seat_count=1,
            kind=kind,
            status="completed" if done else "confirmed",
            version=1 + len(confirmed_by) + done,
            agenda=agenda,
            notes=notes,
            # A long random name, as the page itself would make it
            meeting_link=f"https://meet.jit.si/peerloom-{self.id('room', label).hex}",
            created_at=agreed_at,
            updated_at=settled_at if confirmed_by else agreed_at,
        )
        self._event("session.confirmed", teacher, id_, agreed_at)
        self.add(
            "seats",
            id=self.id("seat", label),
            session_id=id_,
            learner_id=learner.member_id,
            status="active",
            created_at=agreed_at,
            updated_at=agreed_at,
        )
        for who in (teacher, learner):
            self.add(
                "bookings",
                id=self.id("booking", label, who.user_id),
                user_id=who.user_id,
                session_id=id_,
                during=f"[{starts_at.isoformat()},{ends_at.isoformat()})",
                status="active",
                created_at=agreed_at,
                updated_at=agreed_at,
            )
        for who in confirmed_by:
            self.add(
                "reflections",
                id=self.id("reflection", label, who.user_id),
                session_id=id_,
                author_id=who.member_id,
                happened=True,
                created_at=settled_at,
                updated_at=settled_at,
            )
            self._event("reflection.added", who, id_, settled_at)
        if done:
            self._event("session.completed", confirmed_by[-1], id_, settled_at)
            for who, other, name in ((teacher, learner, "taught"), (learner, teacher, "learned")):
                what = "together" if kind == "together" else name
                day = starts_at.astimezone(ZoneInfo(who.zone)).date()
                points = 30 if what == "taught" else 20
                self._xp(who, what, str(id_), points, day, settled_at, skill_id(skill), other)
        return request, id_, agreed_at

    def _xp(
        self,
        who: Someone,
        kind: str,
        source: str,
        points: int,
        day: date,
        at: datetime,
        skill: uuid.UUID | None = None,
        partner: Someone | None = None,
    ) -> None:
        self.add(
            "xp_events",
            id=self.id("xp", who.user_id, kind, source),
            user_id=who.user_id,
            kind=kind,
            source=source,
            points=points,
            day=day,
            space_id=self.space_id if partner else None,
            skill_id=skill,
            partner_id=partner.user_id if partner else None,
            created_at=at,
        )

    def _notify(self, kind: str, subject: uuid.UUID, at: datetime, read: bool) -> None:
        self.add(
            "notifications",
            id=self.id("notice", kind, subject),
            user_id=self.me.user_id,
            kind=kind,
            space_id=self.space_id,
            subject_id=subject,
            read_at=at + timedelta(hours=1) if read else None,
            created_at=at,
        )

    def make_board(self) -> None:
        """Sessions that others confirmed this week, however early in the week it is."""
        local = self.now.astimezone(ZoneInfo(self.zone))
        monday = datetime.combine(
            local.date() - timedelta(days=local.weekday()), time(), ZoneInfo(self.zone)
        ).astimezone(UTC)
        part = (self.now - monday) / (len(THIS_WEEK) + 1)
        latest = (monday + part).replace(minute=0, second=0, microsecond=0)
        for number, (teacher, learner, skill) in enumerate(THIS_WEEK):
            a, b = self.club[teacher], self.club[learner]
            self._book(
                f"board {number}", a, b, skill,
                # Hours apart, because some people are in two of them
                latest - timedelta(hours=3 + 5 * number),
                confirmed_by=(a, b),
                settled_at=monday + part * (number + 1),
            )  # fmt: skip

    def _lesson(self) -> tuple[Someone, str, str, str | None]:
        """Something that the guest neither teaches nor lists, from someone with time."""
        mine = {s.skill.name for s in self.guest.skills}
        taught = {name for p in self.club.values() for name in p.teaches}
        others = [(name, f"A first look at {name}", None) for name in sorted(taught)]
        for skill, agenda, notes in (*LESSONS, *others):
            if skill in mine or skill in self.used:
                continue
            teacher = self._pick(
                p for p in self.club.values() if skill in p.teaches and p.weekly_limit > 1
            )
            if teacher:
                self.used.add(skill)
                return teacher, skill, agenda, notes
        raise LookupError("Nobody is left to teach the guest")  # A guest lists 20 skills at most.

    def _part(
        self, label: str, role: str, starts_at: datetime, answers: int
    ) -> tuple[uuid.UUID, uuid.UUID, datetime, bool]:
        """One session of the guest. `answers` is how many said that it took place, others first.

        Returns the request, the session, when it was agreed, and whether the guest asked.
        """
        if role == "teach":
            for skill, level in self._taught():
                if learner := self._pick(self._learners_of(skill, level)):
                    made = self._book(
                        label, self.me, learner, skill, starts_at,
                        agenda=f"First steps in {skill}, with one small exercise",
                        confirmed_by=((), (learner,), (self.me, learner))[answers],
                    )  # fmt: skip
                    return *made, False
        hard = "3D modelling"  # Nobody teaches it, so people can only learn it together.
        if role == "together" and hard not in {s.skill.name for s in self.guest.skills}:
            other = self._pick(p for p in self.club.values() if hard in p.learns)
            if other:
                made = self._book(
                    label, other, self.me, hard, starts_at, kind="together",
                    agenda="Follow the first tutorial side by side",
                    notes="We both got stuck at the same step, and solved it.",
                    confirmed_by=((), (other,), (self.me, other))[answers],
                )  # fmt: skip
                return *made, True
        teacher, skill, agenda, notes = self._lesson()
        made = self._book(
            label, teacher, self.me, skill, starts_at,
            agenda=agenda,
            notes=notes if answers else None,
            confirmed_by=((), (teacher,), (self.me, teacher))[answers],
        )  # fmt: skip
        return *made, True

    def make_past(self) -> None:
        first, second, ended, coming = PLANS[self.guest.scenario]
        booked = self._quiet_hour(self._day(2))
        self.make_request(booked)  # First, because few people may want what the guest teaches.
        self.used |= {name for *pair, _ in THIS_WEEK for name in pair}
        self._part("first", first, self._quiet_hour(self._day(-19)), answers=2)
        at = self._quiet_hour(self._day(-11))
        _, last, *_ = self._part("second", second, at, answers=2)
        self._notify("session_completed", last, at + SETTLED_AFTER, read=True)
        # The other person has already said that it took place. Now it is the guest's turn.
        self._part("ended", ended, self._quiet_hour(self._day(-1)), answers=1)
        request, _, agreed_at, i_asked = self._part("coming", coming, booked, answers=0)
        if i_asked:
            self._notify("request_accepted", request, agreed_at, read=False)
        self.make_log()

    def _asker(self, skill: str, level: int) -> Someone | None:
        """Someone who wants to learn this from the guest."""
        if self.guest.scenario != "helper":
            return self._pick(self._learners_of(skill, level))
        named = self.club[self.situation.partner]
        return named if named in self._learners_of(skill, level) else None

    def make_request(self, booked: datetime) -> None:
        """One request that waits for the guest's answer."""
        asked_at = self.now - timedelta(hours=2)
        soon = self.guest.scenario == "helper"  # There it is what the guest came for.
        for skill, level in self._taught():
            if asker := self._asker(skill, level):
                id_ = self._ask(
                    "waiting", asker, self.me, self.me, skill,
                    self._meeting_time(asker, booked, soon), asked_at, "pending", None,
                    message=f"Could you show me how to start with {skill}?"
                    " I have a small project in mind.",
                )  # fmt: skip
                return self._notify("request_received", id_, asked_at, read=False)
        for wish in self.guest.skills:
            if not wish.study_together:
                continue
            other = self._pick(
                p
                for number, p in enumerate(self.club.values())
                if abs(p.learns.get(wish.skill.name, (9, 9))[0] - wish.level) <= 1
                and _learns_together(number, p.name, wish.skill.name)
            )
            if other:
                id_ = self._ask(
                    "waiting", other, self.me, self.me, wish.skill.name,
                    self._meeting_time(other, booked), asked_at, "pending", None, kind="together",
                    message="I am learning this too. Shall we do the next lesson together?",
                )  # fmt: skip
                return self._notify("request_received", id_, asked_at, read=False)
        # Nobody can ask the guest for anything, so someone answers an earlier request.
        teacher, skill, *_ = self._lesson()
        earlier = self._ask(
            "earlier", self.me, teacher, teacher, skill, self._quiet_hour(self._day(4)),
            self.now - timedelta(days=1), "declined", asked_at,
        )  # fmt: skip
        id_ = self._ask(
            "waiting", teacher, self.me, teacher, skill, self._meeting_time(teacher, booked),
            asked_at, "pending", None, previous=earlier,
            message="I am busy then. Would this time suit you too?",
        )  # fmt: skip
        self._notify("request_received", id_, asked_at, read=False)

    def _meeting_time(self, other: Someone, booked: datetime, soon: bool = False) -> datetime:
        """An hour when both are free, late enough to leave the next one for someone else."""
        first, last = (self._at(self._day(n), 0) for n in (1 if soon else 3, 9))

        def windows(who: Someone) -> list[tuple[datetime, datetime]]:
            return dated_windows([(*slot, who.zone) for slot in who.free], first, last)

        hour = timedelta(hours=1)
        mine = windows(self.me)
        both = [(max(a, c), min(b, d)) for a, b in mine for c, d in windows(other) if max(a, c) < d]
        for choices in (both, mine):
            fitting = sorted(
                start
                for start, end in choices
                if end - start >= hour and abs(start - booked) >= hour
            )
            if fitting:
                return fitting[0] if soon else fitting[-1]
        return self._quiet_hour(self._day(5))

    def make_log(self) -> None:
        self._xp(self.me, "profile", "profile", 20, self._day(-28), self._at(self._day(-28), 20))
        mine = [s.skill.id for s in self.guest.skills]
        for number, ago in enumerate(LOGGED):
            day, at = self._day(-ago), self._at(self._day(-ago), 21)
            self.add(
                "learning_log",
                id=self.id("log", day),
                user_id=self.me.user_id,
                day=day,
                minutes=(20, 30, 45, 25)[number % 4],
                skill_id=mine[0] if mine else None,
                note=LOG_NOTES[number % len(LOG_NOTES)],
                created_at=at,
                updated_at=at,
            )
            self._xp(self.me, "log", day.isoformat(), 5, day, at, mine[0] if mine else None)

    def named(self) -> tuple[uuid.UUID, str, str | None]:
        """The person whom the scenario is about: a member, or by public id a stranger."""
        name = self.situation.partner
        if name in self.club:
            who = self.club[name]
            return who.member_id, name, who.portrait
        who = self.strangers[name]
        return self.id("public", who.user_id), name, who.portrait


def make_copy(session: Session, sandbox_id: uuid.UUID, guest: GuestProfile, now: datetime) -> Copy:
    """Write everything except the guest's own skills, goals and week.

    The caller adds those through the usual functions, so that the usual rules apply, and then
    calls `publish`.
    """
    copy = Copy(sandbox_id, guest, now)
    copy.make_club()
    copy.make_strangers()
    copy.make_guest(_institution(session, guest))
    copy.make_past()
    copy.make_board()
    copy.save(session)
    _save_resources(session, copy.me.user_id, [s.skill.id for s in guest.skills], now)
    return copy


def publish(session: Session, copy: Copy) -> None:
    """Put the guest in discovery too. They can change or switch off all of it."""
    skills = [
        (s.skill.id, s.direction, s.level, s.target_level, s.study_together)
        for s in copy.guest.skills
    ]
    if skills:
        copy.add_discovery(copy.me, usual_times(copy.week), skills, True)
        copy.save(session)


def _institution(session: Session, guest: GuestProfile) -> uuid.UUID | None:
    """Only one that is listed already. A guest must not add to a list that others see."""
    if not guest.about.institution_name:
        return None
    query = select(Institution.id).where(
        func.lower(Institution.name) == guest.about.institution_name.lower()
    )
    if guest.about.country_code:
        query = query.where(Institution.country_code == guest.about.country_code)
    return session.scalar(query.limit(1))


def _save_resources(
    session: Session, user_id: uuid.UUID, skills: list[uuid.UUID], now: datetime
) -> None:
    """A few links that the guest kept for later, if there are any for these skills."""
    query = (
        select(Resource.id)
        .where(Resource.skill_id.in_(skills), Resource.retired.is_(False))
        .order_by(Resource.language != "en", Resource.level_from, Resource.title)
        .limit(3)
    )
    if found := list(session.scalars(query)):
        rows = [
            {"user_id": user_id, "resource_id": id_, "saved_at": now - timedelta(days=3)}
            for id_ in found
        ]
        session.execute(insert(ResourceMark), rows)
