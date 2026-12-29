"""Every table, imported in one place so that relationships and migrations can find them."""

from app.accounts.models import Invite, KnownDevice, Membership, Space, User, UserSession
from app.db import Base
from app.discovery.models import Recommendation
from app.events.models import Event
from app.idempotency import IdempotentResult
from app.profiles.models import Availability, Goal, MemberSkill, Skill, SkillLink
from app.ratelimit import RateLimit
from app.sessions.models import (
    Booking,
    LearningSession,
    Reflection,
    Seat,
    SessionRequest,
    Swap,
)

__all__ = [
    "Availability",
    "Base",
    "Booking",
    "Event",
    "Goal",
    "IdempotentResult",
    "Invite",
    "KnownDevice",
    "LearningSession",
    "MemberSkill",
    "Membership",
    "RateLimit",
    "Recommendation",
    "Reflection",
    "Seat",
    "SessionRequest",
    "Skill",
    "SkillLink",
    "Space",
    "Swap",
    "User",
    "UserSession",
]
