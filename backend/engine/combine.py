"""Shows helpers and partners in one list. Their scores are never compared.

Helpers come from suggest.py in its own order. Only a missing common language can move one.
"""

from collections.abc import Iterable
from dataclasses import dataclass, replace
from typing import Literal
from uuid import UUID

from engine.graph import swaps
from engine.model import Member, Space
from engine.suggest import Gap, Suggestion, suggest
from engine.together import (
    IN_COMMON,
    NONE_IN_COMMON,
    NOTHING,
    Facts,
    compare_languages,
    in_common,
    partners,
)

RULES = "c1"

Relationship = Literal["mentor", "together", "exchange"]


@dataclass(frozen=True)
class Item:
    person: Suggestion
    relationship: Literal["mentor", "together"]
    exchange: bool = False  # Both can teach the other something they want, and both have room


@dataclass(frozen=True)
class Combined:
    items: tuple[Item, ...]
    gaps: tuple[Gap, ...]
    hidden_by_language: int


def _helpers(space: Space, facts: Facts, me: Member, found: Iterable[Suggestion]) -> list[Item]:
    mine = facts.get(me.id, NOTHING)
    # Everyone in `found` has room. A related skill is not a true exchange.
    two_way = set() if me.full else swaps(space, me)
    items = []
    for person in found:
        theirs = facts.get(person.member_id, NOTHING)
        _, language = compare_languages(mine, theirs)
        shared = [language] if language and language.code == "shared_language" else []
        limits = [language] if language and not shared else []
        said = replace(
            person,
            reasons=(*person.reasons, *shared, *in_common(mine, theirs)),
            warnings=(*person.warnings, *limits),
        )
        items.append(Item(said, "mentor", person.direct and person.member_id in two_way))
    return items


def _alternate(first: list[Item], second: list[Item]) -> list[Item]:
    """Two of the first kind, then one of the second, until both run out."""
    mixed = []
    a, b = list(first), list(second)
    while a or b:
        mixed += [*a[:2], *b[:1]]
        a, b = a[2:], b[1:]
    return mixed


def _mix(items: list[Item], prefer: Relationship | None, unmet: set[UUID]) -> list[Item]:
    """The order for someone who did not ask for one kind only."""
    exchanges = [i for i in items if i.exchange and prefer == "exchange"]
    rest = [i for i in items if not (i.exchange and prefer == "exchange")]
    helpers = [i for i in rest if i.relationship == "mentor" and i.person.direct]
    related = [i for i in rest if i.relationship == "mentor" and not i.person.direct]
    together = [i for i in rest if i.relationship == "together"]
    # Someone at the same level is closer to what is wanted than a teacher of another skill.
    if prefer == "mentor":
        needed = [i for i in together if i.person.wanted in unmet]
        others = [i for i in together if i.person.wanted not in unmet]
        return [*helpers, *needed, *related, *others]
    if prefer == "together":
        return [*_alternate(together, helpers), *related]
    return [*exchanges, *_alternate(helpers, together), *related]


def combine(
    space: Space,
    facts: Facts,
    me: Member,
    skill: UUID | None = None,
    *,
    show: Relationship | None = None,
    prefer: Relationship | None = None,
    only_shared_language: bool = False,
) -> Combined:
    """People of one kind, or of every kind with the preferred one first.

    Someone who could be both appears once: as a helper for the wanted skill itself, or as a
    partner rather than as a helper for a related skill.
    """
    answer = suggest(space, me, skill)
    items = _helpers(space, facts, me, answer.people)
    if show == "exchange":
        items = [i for i in items if i.exchange]
    elif show != "mentor":
        together = [Item(found, "together") for found in partners(space, facts, me, skill)]
        if show is None:
            teaching = {i.person.member_id for i in items if i.person.direct}
            together = [i for i in together if i.person.member_id not in teaching]
            learning = {i.person.member_id for i in together}
            items = [i for i in items if i.person.member_id not in learning]
        else:
            items = []
        items += together

    mine = facts.get(me.id, NOTHING)
    tiers = {
        i.person.member_id: compare_languages(mine, facts.get(i.person.member_id, NOTHING))[0]
        for i in items
    }
    hidden = 0
    if only_shared_language and mine.languages:
        kept = [i for i in items if tiers[i.person.member_id] == IN_COMMON]
        hidden, items = len(items) - len(kept), kept
    ordered: list[Item] = []
    unmet = {gap.skill for gap in answer.gaps}
    for last in (False, True):  # People without a common language come after everyone else.
        part = [i for i in items if (tiers[i.person.member_id] == NONE_IN_COMMON) == last]
        ordered += _mix(part, prefer, unmet) if show is None else part
    return Combined(tuple(ordered), answer.gaps, hidden)
