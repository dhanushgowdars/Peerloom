"""Every table, imported in one place so that relationships and migrations can find them."""

from app.about.models import Institution, LearnerProfile
from app.accounts.models import Invite, KnownDevice, Membership, Space, User, UserSession
from app.activity.models import LearningLog, Notification, XpEvent
from app.db import Base
from app.discovery.models import Recommendation
from app.events.models import Event
from app.guests.models import Sandbox
from app.idempotency import IdempotentResult
from app.network.models import Block, Contact, DiscoveryProfile, DiscoverySkill, Report
from app.profiles.models import Availability, Goal, MemberSkill, Skill, SkillLink
from app.ratelimit import RateLimit
from app.resources.models import PathStep, Resource, ResourceMark, SessionResource
from app.sessions.models import (
    Booking,
    LearningSession,
    Reflection,
    Seat,
    SessionRequest,
    Swap,
)
from app.videos.models import SessionVideo, Video, VideoMark, VideoSearch

__all__ = [
    "Availability",
    "Base",
    "Block",
    "Booking",
    "Contact",
    "DiscoveryProfile",
    "DiscoverySkill",
    "Event",
    "Goal",
    "IdempotentResult",
    "Institution",
    "Invite",
    "KnownDevice",
    "LearnerProfile",
    "LearningLog",
    "LearningSession",
    "MemberSkill",
    "Membership",
    "Notification",
    "PathStep",
    "RateLimit",
    "Recommendation",
    "Reflection",
    "Report",
    "Resource",
    "ResourceMark",
    "Sandbox",
    "Seat",
    "SessionRequest",
    "SessionResource",
    "SessionVideo",
    "Skill",
    "SkillLink",
    "Space",
    "Swap",
    "User",
    "UserSession",
    "Video",
    "VideoMark",
    "VideoSearch",
    "XpEvent",
]
