"""One space at one moment, as the engine sees it."""

import hashlib
from collections.abc import Iterable, Mapping
from dataclasses import dataclass, field
from uuid import UUID

from engine.week import Week


@dataclass(frozen=True)
class Member:
    id: UUID
    teaches: Mapping[UUID, int] = field(default_factory=dict)  # Skill to level
    closed: frozenset[UUID] = frozenset()  # Taught, but not open to requests
    learns: Mapping[UUID, tuple[int, int]] = field(default_factory=dict)  # To level and target
    goals: frozenset[UUID] = frozenset()  # Private. Only ever filled in for the person asking.
    week: Week = ()  # Private. Empty means that no free time was entered.
    weekly_limit: int = 3
    sessions: int = 0  # Already agreed to teach this week

    def level(self, skill: UUID) -> int:
        return max(self.teaches.get(skill, 0), self.learns.get(skill, (0, 0))[0])

    def wants(self, skill: UUID) -> bool:
        return skill in self.learns and self.learns[skill][1] > self.level(skill)

    @property
    def full(self) -> bool:
        return self.sessions >= self.weekly_limit


class Space:
    """The people in one space, with the lookups that every question needs."""

    def __init__(
        self,
        members: Iterable[Member],
        related: Iterable[tuple[UUID, UUID]] = (),
        needed_first: Iterable[tuple[UUID, UUID]] = (),
    ) -> None:
        self.members = {member.id: member for member in sorted(members, key=lambda m: m.id)}
        self.needed_first = sorted(set(needed_first))
        self.related: dict[UUID, set[UUID]] = {}
        for a, b in related:
            self.related.setdefault(a, set()).add(b)
            self.related.setdefault(b, set()).add(a)
        self.teachers: dict[UUID, list[Member]] = {}
        self.learners: dict[UUID, list[Member]] = {}
        for member in self.members.values():
            for skill in member.teaches:
                self.teachers.setdefault(skill, []).append(member)
            for skill in member.learns:
                if member.wants(skill):
                    self.learners.setdefault(skill, []).append(member)


def can_teach(helper: Member, learner: Member, skill: UUID) -> bool:
    """Open to requests for the skill, and at least one level above the learner."""
    return (
        helper.id != learner.id
        and skill in helper.teaches
        and skill not in helper.closed
        and helper.level(skill) > learner.level(skill)
    )


def taught_wants(helper: Member, learner: Member) -> tuple[UUID, ...]:
    """What the learner wants and this person can teach."""
    return tuple(
        sorted(s for s in learner.learns if learner.wants(s) and can_teach(helper, learner, s))
    )


def tie_break(viewer: UUID, other: UUID) -> bytes:
    """Fixed for one viewer but different between viewers, so ties do not favour one person."""
    return hashlib.sha256(viewer.bytes + other.bytes).digest()
