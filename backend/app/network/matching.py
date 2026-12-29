"""Orders the people that a search found, with the same engine as inside a community.

People are known here by their public ids only. Nothing in this file reads the database.
"""

import uuid
from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from functools import lru_cache
from zoneinfo import ZoneInfo, available_timezones

from app.network.facts import Facts
from engine.model import Member, Space, taught_wants, tie_break
from engine.suggest import SHOWN_WINDOWS, suggest
from engine.week import Week, make_week, shared_windows

PARTS = {
    "morning": (6 * 60, 12 * 60),
    "afternoon": (12 * 60, 17 * 60),
    "evening": (17 * 60, 22 * 60),
    "night": (22 * 60, 24 * 60),
}
USUAL_TIMES = [f"{day}_{part}" for day in range(7) for part in PARTS]
HELPERS_BEFORE_A_PARTNER = 2


@dataclass(frozen=True)
class Someone:
    """One person as a search may use them. What they do not show is empty."""

    member: Member
    together: frozenset[uuid.UUID]
    facts: Facts
    usual_times: tuple[str, ...]
    time_zone: str


@dataclass(frozen=True)
class Note:
    """A reason or a warning."""

    code: str
    skills: tuple[uuid.UUID, ...] = ()
    levels: int | None = None
    times: tuple[str, ...] = ()  # My own usual times
    languages: tuple[str, ...] = ()


@dataclass(frozen=True)
class Found:
    person: uuid.UUID
    relationship: str
    exchange: bool
    wanted: uuid.UUID
    reasons: tuple[Note, ...]
    warnings: tuple[Note, ...]


# --- Time -------------------------------------------------------------------------------


@lru_cache(maxsize=2048)
def _part_week(code: str, zone: str, monday: date) -> Week:
    day, part = code.split("_")
    return make_week([(int(day), *PARTS[part], zone)], monday)


def usual_week(codes: Iterable[str], zone: str, monday: date) -> Week:
    merged: list[tuple[int, int]] = []
    for start, end in sorted(w for code in codes for w in _part_week(code, zone, monday)):
        if merged and start <= merged[-1][1]:
            merged[-1] = (merged[-1][0], max(end, merged[-1][1]))
        else:
            merged.append((start, end))
    return tuple(merged)


@lru_cache(maxsize=1)
def _zones() -> dict[str, ZoneInfo]:
    return {name: ZoneInfo(name) for name in available_timezones()}


def zone_offset(zone: str, moment: datetime) -> int:
    return int((moment.astimezone(ZoneInfo(zone)).utcoffset() or timedelta()).total_seconds()) // 60


@lru_cache(maxsize=256)
def zones_near(zone: str, hour: datetime, within: int = 180) -> tuple[str, ...]:
    """Time zones whose clocks are at most three hours from this one."""
    mine = zone_offset(zone, hour)
    near = []
    for name, info in _zones().items():
        offset = hour.astimezone(info).utcoffset() or timedelta()
        apart = abs(int(offset.total_seconds()) // 60 - mine) % 1440
        if min(apart, 1440 - apart) <= within:
            near.append(name)
    return tuple(sorted(near))


# --- What two people have in common -----------------------------------------------------


def _language(me: Someone, other: Someone) -> tuple[int, Note]:
    """A common language comes first and none comes last. A hidden one is like an unlisted one."""
    mine, theirs = me.facts.languages, other.facts.languages
    if not mine or not theirs:
        return 1, Note("language_not_listed")
    common = sorted(mine.keys() & theirs.keys())
    if not common:
        return 2, Note("no_shared_language")
    well = tuple(c for c in common if "conversational" not in (mine[c], theirs[c]))
    if well:
        return 0, Note("shared_language", languages=well)
    return 0, Note("partly_shared_language", languages=tuple(common))


def _common(me: Someone, other: Someone, monday: date) -> tuple[list[Note], list[Note]]:
    """Reasons and warnings about language and time, for every kind of partner."""
    reasons: list[Note] = []
    warnings: list[Note] = []
    _, language = _language(me, other)
    (reasons if language.code == "shared_language" else warnings).append(language)
    # My own usual times, never when exactly the other person is free
    times = tuple(
        code
        for code in me.usual_times
        if shared_windows(_part_week(code, me.time_zone, monday), other.member.week)
    )
    if times:
        reasons.append(Note("shared_time", times=times[:SHOWN_WINDOWS]))
    elif me.member.week and other.member.week:
        warnings.append(Note("no_shared_time"))
    return reasons, warnings


def _shared_minutes(me: Someone, other: Someone) -> int:
    windows = shared_windows(me.member.week, other.member.week)
    return min(sum(end - start for start, end in windows), 120) if windows else 0


# --- The three kinds of partner ---------------------------------------------------------


def _helpers(
    me: Someone, others: dict[uuid.UUID, Someone], skill: uuid.UUID | None, monday: date
) -> list[Found]:
    """People who can teach me, in the unchanged order of the engine."""
    space = Space([me.member, *(other.member for other in others.values())])
    found = []
    for item in suggest(space, me.member, skill).people:
        reasons, warnings = _common(me, others[item.member_id], monday)
        own = [
            Note(r.code, r.skills, r.levels or None)
            for r in item.reasons
            if r.code != "shared_time"
        ]
        swaps = any(r.code == "can_swap" for r in own)
        found.append(
            Found(
                item.member_id, "mentor", swaps, item.wanted,
                (*own, *reasons), tuple(warnings),
            )
        )  # fmt: skip
    return found


def find_partners(
    me: Someone, others: dict[uuid.UUID, Someone], skills: Sequence[uuid.UUID], monday: date
) -> list[Found]:
    """People who would learn the same skill with me, best first.

    The one place to replace when engine/together.py exists. The rule here is a simple version
    of it: both want the skill and agreed to learn it together, at most one level apart. The
    order is language, level, time.
    """
    ranked = []
    for skill in skills:
        if skill not in me.together or not me.member.wants(skill):
            continue
        level, target = me.member.level(skill), me.member.learns[skill][1]
        for id_, other in others.items():
            if skill not in other.together or not other.member.wants(skill):
                continue
            theirs = other.member.level(skill)
            if abs(theirs - level) > 1:
                continue
            reasons, warnings = _common(me, other, monday)
            same = Note("same_level" if theirs == level else "near_level", levels=theirs)
            own = [Note("both_learning", (skill,)), same]
            if other.member.learns[skill][1] == target:
                own.append(Note("same_target"))
            place = (
                _language(me, other)[0],
                abs(theirs - level),
                -_shared_minutes(me, other),
                tie_break(me.member.id, id_),
                skill,
            )
            made = Found(id_, "together", False, skill, (*own, *reasons), tuple(warnings))
            ranked.append((place, made))
    return [found for _, found in sorted(ranked, key=lambda pair: pair[0])]


def _learners(
    me: Someone, others: dict[uuid.UUID, Someone], skill: uuid.UUID | None, monday: date
) -> list[Found]:
    """People whom I can teach."""
    ranked = []
    for id_, other in others.items():
        wants = [s for s in taught_wants(me.member, other.member) if skill in (None, s)]
        if not wants:
            continue
        swap = bool(taught_wants(other.member, me.member))
        reasons, warnings = _common(me, other, monday)
        place = (not swap, -_shared_minutes(me, other), tie_break(me.member.id, id_))
        made = Found(id_, "can_help", swap, wants[0], tuple(reasons), tuple(warnings))
        ranked.append((place, made))
    return [found for _, found in sorted(ranked, key=lambda pair: pair[0])]


def arrange(
    me: Someone,
    others: dict[uuid.UUID, Someone],
    relationship: str,
    skill: uuid.UUID | None,
    monday: date,
) -> list[Found]:
    """Everyone who fits, each once. People without a common language come after all others."""
    helpers: list[Found] = []
    partners: list[Found] = []
    if relationship == "can_help":
        found = _learners(me, others, skill, monday)
    else:
        if relationship != "together":
            helpers = _helpers(me, others, skill, monday)
        if relationship == "exchange":
            helpers = [item for item in helpers if item.exchange]
        if relationship in {"any", "together"}:
            skills = sorted(me.member.learns) if skill is None else [skill]
            partners = find_partners(me, others, skills, monday)
        found = []
        while helpers or partners:
            found += helpers[:HELPERS_BEFORE_A_PARTNER] + partners[:1]
            helpers, partners = helpers[HELPERS_BEFORE_A_PARTNER:], partners[1:]
    once: dict[uuid.UUID, Found] = {}
    for item in found:
        once.setdefault(item.person, item)
    return sorted(once.values(), key=lambda item: _language(me, others[item.person])[0] == 2)
