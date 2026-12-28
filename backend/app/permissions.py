"""The permission table. Every space route names one action from it.

The wording in `Action` matches docs/PRODUCT_SPECIFICATION.md, and a test compares them.
Actions for later phases are added when they are built.
"""

from enum import StrEnum
from typing import Literal

Role = Literal["member", "organiser"]


class Action(StrEnum):
    VIEW_SPACE = "See the space, its members, and the skills they offer or want"
    EDIT_OWN_PROFILE = "Edit a profile, goals or free time"
    MANAGE_INVITES = "Create, list or cancel invites"
    MANAGE_MEMBERS = "Change roles or remove a member"
    MANAGE_SPACE = "Rename the space or change its time zone"
    ADD_SKILL = "Add a skill to the space"
    LEAVE_SPACE = "Leave the space"
    VIEW_SHARED_TIME = "See another member's free time"  # Only the hours both share
    VIEW_GAPS = "See skill gaps and unanswered request counts"  # Requests come in Phase 3


_EVERYONE = frozenset(
    {Action.VIEW_SPACE, Action.EDIT_OWN_PROFILE, Action.LEAVE_SPACE, Action.VIEW_SHARED_TIME}
)

PERMISSIONS: dict[Role, frozenset[Action]] = {
    "member": _EVERYONE,
    "organiser": _EVERYONE
    | {
        Action.MANAGE_INVITES,
        Action.MANAGE_MEMBERS,
        Action.MANAGE_SPACE,
        Action.ADD_SKILL,
        Action.VIEW_GAPS,
    },
}


def allowed(role: Role, action: Action) -> bool:
    return action in PERMISSIONS[role]
