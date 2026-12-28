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


_EVERYONE = frozenset({Action.VIEW_SPACE, Action.EDIT_OWN_PROFILE, Action.LEAVE_SPACE})

PERMISSIONS: dict[Role, frozenset[Action]] = {
    "member": _EVERYONE,
    "organiser": _EVERYONE
    | {Action.MANAGE_INVITES, Action.MANAGE_MEMBERS, Action.MANAGE_SPACE, Action.ADD_SKILL},
}


def allowed(role: Role, action: Action) -> bool:
    return action in PERMISSIONS[role]
