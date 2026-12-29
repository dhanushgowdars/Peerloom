"""Partners who learn the same skill together. Nobody teaches, so nobody has to know more.

The rules are written in docs/RECOMMENDATION_ENGINE.md. Changing one needs a new RULES value.
They are separate from the rules for helpers in suggest.py, which never change with these.
"""

from collections.abc import Mapping
from dataclasses import dataclass, field
from uuid import UUID

from engine.model import Member, Space, tie_break
from engine.suggest import SHOWN_WINDOWS, Reason, Suggestion, wanted_skills
from engine.week import shared_windows

RULES = "t1"
MOST_STUDY_SESSIONS = 3  # In any seven days
ENOUGH_TIME = 120  # Minutes
COUNTED_INTERESTS = 3
CONVERSATIONAL = "conversational"

IN_COMMON, UNKNOWN, NONE_IN_COMMON = range(3)


@dataclass(frozen=True)
class About:
    """What the helper rules do not know about someone. Everything can be missing."""

    together: frozenset[UUID] = frozenset()  # Skills they would learn with someone
    study_sessions: int = 0  # Learning together, agreed for the next seven days
    languages: Mapping[str, str] = field(default_factory=dict)  # Code to comfort
    interests: frozenset[str] = frozenset()
    department: str | None = None
    institution: UUID | None = None

    @property
    def full(self) -> bool:
        return self.study_sessions >= MOST_STUDY_SESSIONS


NOTHING = About()
Facts = Mapping[UUID, About]


@dataclass(frozen=True)
class Fact(Reason):
    """A reason that can also name languages or interests."""

    languages: tuple[str, ...] = ()
    interests: tuple[str, ...] = ()


def compare_languages(a: About, b: About) -> tuple[int, Reason | None]:
    """Whether two people could talk, and what to say about it.

    Only what both entered counts. Nothing is said when neither entered anything.
    """
    if not a.languages or not b.languages:
        missing = bool(a.languages) != bool(b.languages)
        return UNKNOWN, Fact("language_not_listed") if missing else None
    common = sorted(a.languages.keys() & b.languages.keys())
    if not common:
        return NONE_IN_COMMON, Fact("no_shared_language")
    easy = [c for c in common if CONVERSATIONAL not in (a.languages[c], b.languages[c])]
    if easy:
        return IN_COMMON, Fact("shared_language", languages=tuple(easy))
    return IN_COMMON, Fact("partly_shared_language", languages=tuple(common))


def in_common(a: About, b: About) -> list[Reason]:
    """Facts to show beside any partner. Only shared interests can change an order."""
    found: list[Reason] = []
    if interests := sorted(a.interests & b.interests):
        found.append(Fact("shared_interest", interests=tuple(interests)))
    if a.department and a.department == b.department:
        found.append(Fact("same_department"))
    if a.institution and a.institution == b.institution:
        found.append(Fact("same_institution"))
    return found


def are_partners(a: Member, about_a: About, b: Member, about_b: About, skill: UUID) -> bool:
    """The same answer for both people, whoever asks."""
    return (
        a.id != b.id
        and a.wants(skill)
        and b.wants(skill)
        and skill in about_a.together
        and skill in about_b.together
        and abs(a.level(skill) - b.level(skill)) <= 1
        and not about_a.full
        and not about_b.full
    )


Key = tuple[int, int, bool, int, bool, int, int, bytes, UUID]


def _judge(
    me: Member, mine: About, other: Member, theirs: About, skill: UUID
) -> tuple[Key, Suggestion]:
    level, their_level = me.level(skill), other.level(skill)
    goal = skill in me.goals
    windows = shared_windows(me.week, other.week)
    minutes = sum(end - start for start, end in windows)
    same_target = me.learns[skill][1] == other.learns[skill][1]
    tier, language = compare_languages(mine, theirs)
    shared = in_common(mine, theirs)

    # Compared one after another, without weights.
    key: Key = (
        tier,
        abs(level - their_level),
        not goal,
        0 if minutes >= ENOUGH_TIME else 1 if minutes else 2,
        not same_target,
        theirs.study_sessions,
        -min(len(mine.interests & theirs.interests), COUNTED_INTERESTS),
        tie_break(me.id, other.id),
        skill,
    )

    reasons = [
        Reason("both_learning", (skill,)),
        Reason("same_level" if level == their_level else "near_level", (skill,), their_level),
    ]
    if goal:
        reasons.append(Reason("serves_goal", (skill,)))
    if windows:
        reasons.append(Reason("shared_time", windows=windows[:SHOWN_WINDOWS]))
    if same_target:
        reasons.append(Reason("same_target", (skill,)))
    warnings = [] if windows else [Reason("no_shared_time")]
    if language:
        (reasons if language.code == "shared_language" else warnings).append(language)
    # Partners are never scored, so this is always 0.
    found = Suggestion(
        member_id=other.id,
        wanted=skill,
        taught=skill,
        direct=True,
        reasons=(*reasons, *shared),
        warnings=tuple(warnings),
        score=0,
    )
    return key, found


def partners(
    space: Space, facts: Facts, me: Member, skill: UUID | None = None
) -> tuple[Suggestion, ...]:
    """People to learn with, best first. Each appears once, for the skill that fits best."""
    mine = facts.get(me.id, NOTHING)
    judged = [
        _judge(me, mine, other, theirs, wanted)
        for wanted in (wanted_skills(me) if skill is None else (skill,))
        for other in space.learners.get(wanted, [])
        for theirs in [facts.get(other.id, NOTHING)]
        if are_partners(me, mine, other, theirs, wanted)
    ]
    judged.sort(key=lambda pair: pair[0])
    people: dict[UUID, Suggestion] = {}
    for _, found in judged:
        people.setdefault(found.member_id, found)
    return tuple(people.values())
