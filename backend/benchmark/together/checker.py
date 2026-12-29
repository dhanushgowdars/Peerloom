"""Works out the rules again, from the written document, without calling the engine.

It reads the raw fields of people and facts. Free time is a set of minutes.
"""

import hashlib
from functools import lru_cache
from typing import Any
from uuid import UUID

WEEK = 10080
MENTOR_CODES = {"teaches_skill", "related_skill", "level_above"}
TOGETHER_CODES = {"both_learning", "same_level", "near_level", "same_target"}


def level(person: Any, skill: UUID) -> int:
    listed = [person.teaches[skill]] if skill in person.teaches else []
    listed += [person.learns[skill][0]] if skill in person.learns else []
    return max(listed, default=0)


def wants(person: Any) -> set[UUID]:
    return {s for s, (_, target) in person.learns.items() if level(person, s) < target}


@lru_cache(maxsize=1000)
def _minutes(week: tuple[tuple[int, int], ...]) -> frozenset[int]:
    return frozenset(m for start, end in week for m in range(start, end))


@lru_cache(maxsize=1000)
def shared(a: tuple[tuple[int, int], ...], b: tuple[tuple[int, int], ...]) -> list[tuple[int, int]]:
    both = sorted(_minutes(a) & _minutes(b))
    runs: list[list[int]] = []
    for minute in both:
        if runs and runs[-1][1] == minute:
            runs[-1][1] = minute + 1
        else:
            runs.append([minute, minute + 1])
    if len(runs) > 1 and runs[0][0] == 0 and runs[-1][1] == WEEK:
        runs[-1][1] += runs.pop(0)[1]
    return [(start, end) for start, end in runs if end - start >= 30]


def _of(about: Any, name: str, default: Any) -> Any:
    return getattr(about, name) if about is not None else default


def language(about_a: Any, about_b: Any) -> tuple[str | None, tuple[str, ...]]:
    a, b = (_of(x, "languages", {}) for x in (about_a, about_b))
    if len(a) == 0 or len(b) == 0:
        return ("language_not_listed" if len(a) + len(b) else None), ()
    both = [code for code in sorted(a) if code in b]
    easy = [c for c in both if a[c] != "conversational" and b[c] != "conversational"]
    if easy:
        return "shared_language", tuple(easy)
    return ("partly_shared_language", tuple(both)) if both else ("no_shared_language", ())


def partners(space: Any, facts: Any, me: Any) -> set[tuple[UUID, UUID]]:
    """Every allowed (person, skill)."""
    found: set[tuple[UUID, UUID]] = set()
    mine = facts.get(me.id)
    if mine is None or mine.study_sessions >= 3:
        return found
    for other in space.members.values():
        theirs = facts.get(other.id)
        if other.id == me.id or theirs is None or theirs.study_sessions >= 3:
            continue
        for skill in wants(me) & wants(other) & mine.together & theirs.together:
            if level(me, skill) - level(other, skill) in {-1, 0, 1}:
                found.add((other.id, skill))
    return found


def expected_order(space: Any, facts: Any, me: Any) -> list[tuple[UUID, UUID]]:
    """The people in order, each with the skill that they are shown for."""
    ranked = []
    for person, skill in partners(space, facts, me):
        other, mine, theirs = space.members[person], facts[me.id], facts[person]
        code, _ = language(mine, theirs)
        time = sum(end - start for start, end in shared(me.week, other.week))
        worst_first = [
            {"no_shared_language": 2, "language_not_listed": 1, None: 1}.get(code, 0),
            0 if level(me, skill) == level(other, skill) else 1,
            0 if skill in me.goals else 1,
            [2, 1, 0][(time > 0) + (time >= 120)],
            0 if me.learns[skill][1] == other.learns[skill][1] else 1,
            theirs.study_sessions,
            3 - min(3, len(mine.interests & theirs.interests)),
        ]
        ranked.append(
            (worst_first, hashlib.sha256(me.id.bytes + person.bytes).hexdigest(), skill, person)
        )
    order: list[tuple[UUID, UUID]] = []
    for _, _, skill, person in sorted(ranked):
        if person not in {p for p, _ in order}:
            order.append((person, skill))
    return order


def can_teach(helper: Any, learner: Any, skill: UUID) -> bool:
    return (
        skill in helper.teaches
        and skill not in helper.closed
        and level(helper, skill) > level(learner, skill)
    )


def expected_people(space: Any, facts: Any, me: Any) -> set[UUID]:
    """Everyone who belongs in a combined list, so that nobody is lost without a word."""

    def helpers(skill: UUID) -> set[UUID]:
        others = [m for m in space.members.values() if m.id != me.id]
        free = [m for m in others if m.sessions < m.weekly_limit]
        return {m.id for m in free if can_teach(m, me, skill)}

    people = {person for person, _ in partners(space, facts, me)}
    for skill in wants(me):
        near = [helpers(s) for s in space.related.get(skill, ())]
        people |= helpers(skill) or set().union(*near)
    return people


def is_exchange(me: Any, other: Any, item: Any) -> bool:
    """Direct in both directions, with room in both weeks."""
    return (
        item.person.wanted == item.person.taught
        and can_teach(other, me, item.person.wanted)
        and any(can_teach(me, other, s) for s in wants(other))
        and me.sessions < me.weekly_limit
        and other.sessions < other.weekly_limit
    )


def false_statements(space: Any, facts: Any, me: Any, item: Any) -> list[str]:
    """Codes of anything said about one person that is untrue, missing or unexpected."""
    said = item.person
    other = space.members[said.member_id]
    mine, theirs = facts.get(me.id), facts.get(other.id)
    windows = shared(me.week, other.week)
    skill = said.wanted
    code, languages = language(mine, theirs)
    interests = tuple(sorted(_of(mine, "interests", set()) & _of(theirs, "interests", set())))
    truth: dict[str, Any] = {
        "serves_goal": skill in me.goals,
        "shared_time": tuple(windows[:3]),
        "no_shared_time": not windows,
        "shared_interest": interests,
        "same_department": bool(_of(mine, "department", None))
        and _of(mine, "department", None) == _of(theirs, "department", None),
        "same_institution": bool(_of(mine, "institution", None))
        and _of(mine, "institution", None) == _of(theirs, "institution", None),
    }
    if code:
        truth[code] = languages or True
    if item.relationship == "together":
        gap = level(other, skill) - level(me, skill)
        truth |= {
            "both_learning": skill in wants(me) and skill in wants(other),
            "same_level": gap == 0 and ("level", level(other, skill)),
            "near_level": abs(gap) == 1 and ("level", level(other, skill)),
            "same_target": me.learns[skill][1] == other.learns[skill][1],
        }
    else:
        direct = said.taught == skill
        swap = tuple(sorted(s for s in wants(other) if can_teach(me, other, s)))
        truth |= {
            "teaches_skill": direct and can_teach(other, me, skill),
            "related_skill": not direct
            and can_teach(other, me, said.taught)
            and said.taught in space.related.get(skill, ()),
            "level_above": ("level", level(other, said.taught) - level(me, said.taught)),
            "can_swap": swap,
        }
    told: dict[str, Any] = {}
    for reason in (*said.reasons, *said.warnings):
        told[reason.code] = {
            "shared_time": reason.windows,
            "same_level": ("level", reason.levels),
            "near_level": ("level", reason.levels),
            "level_above": ("level", reason.levels),
            "can_swap": reason.skills,
        }.get(reason.code, True)
        if reason.code in {"shared_language", "partly_shared_language"}:
            told[reason.code] = reason.languages
        if reason.code == "shared_interest":
            told[reason.code] = reason.interests
    true = {name: value for name, value in truth.items() if value}
    wrong = [name for name in true.keys() | told.keys() if true.get(name) != told.get(name)]
    limits = {r.code for r in said.warnings}
    allowed = {
        "no_shared_time",
        "no_shared_language",
        "partly_shared_language",
        "language_not_listed",
    }
    if limits != allowed & true.keys():
        wrong.append("a limit that is not shown as one")
    if item.exchange != (item.relationship == "mentor" and is_exchange(me, other, item)):
        wrong.append("exchange")
    return wrong


def false_order(space: Any, facts: Any, me: Any, items: Any) -> list[str]:
    """Faults in one combined list, whatever kinds it holds."""
    wrong = []
    people = [i.person.member_id for i in items]
    if len(people) != len(set(people)) or me.id in people:
        wrong.append("someone is shown twice, or to themselves")
    if set(people) != expected_people(space, facts, me):
        wrong.append("someone is missing, or should not be here")
    none = [language(facts.get(me.id), facts.get(p))[0] == "no_shared_language" for p in people]
    if none != sorted(none):
        wrong.append("someone without a common language comes before someone else")
    for part in (False, True):
        kinds = [
            "related" if i.person.wanted != i.person.taught else i.relationship
            for i, last in zip(items, none, strict=True)
            if last == part
        ]
        first = kinds.index("related") if "related" in kinds else len(kinds)
        if set(kinds[first:]) - {"related"}:
            wrong.append("a related skill comes before the skill itself")
        for n, kind in enumerate(kinds[:first]):
            # Two helpers and then one partner, until one of them runs out
            due = "together" if n % 3 == 2 else "mentor"
            if kind != due and due in kinds[n:first]:
                wrong.append("the pattern is broken")
                break
    return wrong
