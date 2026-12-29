"""The rules of section 13, as plain functions of what was written down. No database here."""

import uuid
from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from datetime import date, timedelta
from typing import Protocol

SESSION_KINDS = ("learned", "taught", "together")
# Only these count on a community's leaderboard
BOARD_KINDS = (*SESSION_KINDS, "swap")
# These make a day active
ACTIVE_KINDS = ("log", "resource", *SESSION_KINDS, "swap")

POINTS = {
    "profile": 20,
    "log": 5,
    "resource": 5,
    "goal": 15,
    "learned": 20,
    "taught": 30,
    "together": 20,
    "swap": 20,
}
DAILY_LIMIT = 100
SESSIONS_A_DAY = 2  # In each role
RESOURCES_A_DAY = 2
PAIR_LIMIT = 2
PAIR_DAYS = 7
RANKS = (0, 50, 150, 300, 500, 800, 1200, 1700)


class Entry(Protocol):
    @property
    def kind(self) -> str: ...
    @property
    def day(self) -> date: ...
    @property
    def points(self) -> int: ...
    @property
    def partner_id(self) -> uuid.UUID | None: ...


def week(day: date) -> date:
    """The Monday of its week."""
    return day - timedelta(days=day.weekday())


def points_for(kind: str, day: date, history: Iterable[Entry]) -> int:
    """What a new entry is worth after the limits. The pair limit is checked separately."""
    earned = [e for e in history if e.points > 0]
    today = [e for e in earned if e.day == day]
    if kind in SESSION_KINDS and sum(e.kind == kind for e in today) >= SESSIONS_A_DAY:
        return 0
    if kind == "resource" and sum(e.kind == kind for e in today) >= RESOURCES_A_DAY:
        return 0
    if kind == "goal" and any(e.kind == kind and week(e.day) == week(day) for e in earned):
        return 0
    return max(0, min(POINTS[kind], DAILY_LIMIT - sum(e.points for e in today)))


def pair_is_full(day: date, counted: Sequence[date]) -> bool:
    """Whether one more on this day would make three within some seven days."""
    return any(
        sum(0 <= (other - day).days + back < PAIR_DAYS for other in counted) >= PAIR_LIMIT
        for back in range(PAIR_DAYS)
    )


def rank(xp: int) -> tuple[int, int, int | None]:
    """The number of the rank, where it starts, and where the next one starts."""
    number = sum(xp >= start for start in RANKS)
    return number, RANKS[number - 1], RANKS[number] if number < len(RANKS) else None


@dataclass(frozen=True)
class Streak:
    current: int
    longest: int
    active_today: bool
    grace_left: bool


def streak(days: Iterable[date], today: date) -> tuple[Streak, list[date]]:
    """The streak, and the days on which a run first reached each length.

    One missed day in each week is forgiven and adds nothing. The second returned value has
    the day on which the longest run so far grew, so its n-th item is when n was first reached.
    """
    active = sorted(set(days))
    length, forgiven, last = 0, set[date](), None
    reached: list[date] = []

    def bridge(first: date, end: date) -> bool:
        """Forgive every day from `first` up to, but not including, `end`."""
        while first < end:
            if week(first) in forgiven:
                return False
            forgiven.add(week(first))
            first += timedelta(days=1)
        return True

    for day in active:
        if last is None or not bridge(last + timedelta(days=1), day):
            length, forgiven = 0, set[date]()
        length, last = length + 1, day
        if length > len(reached):
            reached.append(day)
    # Someone who moved west can have a day that is later than their today.
    now = max([today, *active[-1:]])
    alive = last is not None and bridge(last + timedelta(days=1), now)
    current = length if alive else 0
    grace_left = not (alive and week(now) in forgiven)
    return Streak(current, len(reached), today in active, grace_left), reached


NEEDED = {
    "first_session": 1,
    "first_taught": 1,
    "exchange": 1,
    "together": 1,
    "streak_7": 7,
    "steady_4_weeks": 4,
    "partners_3": 3,
    "contributor": 5,
}


@dataclass(frozen=True)
class Achievement:
    code: str
    done: int
    needed: int
    earned_on: date | None


def achievements(history: Iterable[Entry]) -> list[Achievement]:
    """Worked out from the entries each time, including those worth no points."""
    rows = sorted(history, key=lambda e: e.day)
    sessions = [e for e in rows if e.kind in SESSION_KINDS]
    _, reached = streak([e.day for e in rows if e.kind in ACTIVE_KINDS], date.min)

    weeks: list[date] = []  # The day on which a run of weeks first reached each length
    run, previous = 0, None
    for entry in sessions:
        monday = week(entry.day)
        if monday == previous:
            continue
        run = run + 1 if previous and monday - previous == timedelta(days=7) else 1
        previous = monday
        if run > len(weeks):
            weeks.append(entry.day)

    partners: dict[uuid.UUID, date] = {}
    for entry in sessions:
        if entry.partner_id:
            partners.setdefault(entry.partner_id, entry.day)

    taught = [e.day for e in sessions if e.kind == "taught"]
    found = {
        "first_session": [e.day for e in sessions],
        "first_taught": taught,
        "exchange": [e.day for e in rows if e.kind == "swap"],
        "together": [e.day for e in sessions if e.kind == "together"],
        "streak_7": reached,
        "steady_4_weeks": weeks,
        "partners_3": sorted(partners.values()),
        "contributor": taught,
    }
    return [
        Achievement(code, min(len(days), n), n, days[n - 1] if len(days) >= n else None)
        for code, n in NEEDED.items()
        for days in [found[code]]
    ]
