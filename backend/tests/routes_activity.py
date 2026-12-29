"""Every route of app/activity, for the checks in test_permissions.py."""

from typing import Any

from app.permissions import Action

# Below /spaces/{space_id}: the action, a valid body, and the kind of thing the path names
SPACE_ROUTES: dict[tuple[str, str], tuple[Action, Any, str]] = {
    ("GET", "/leaderboard"): (Action.VIEW_SPACE, None, ""),
    ("PUT", "/leaderboard/me"): (Action.EDIT_OWN_PROFILE, {"joined": True}, ""),
}
# Needs an account, and answers 401 without one, whatever the address and body
SIGNED_IN: set[tuple[str, str]] = {
    ("GET", "/me/progress"),
    ("PUT", "/me/learning-log/{date}"),
    ("GET", "/me/notifications"),
    ("POST", "/me/notifications/read"),
}
PUBLIC: set[tuple[str, str]] = set()
