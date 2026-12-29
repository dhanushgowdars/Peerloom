"""Every route of app/about, for the checks in test_permissions.py."""

from typing import Any

from app.permissions import Action

# Below /spaces/{space_id}: the action, a valid body, and the kind of thing the path names
SPACE_ROUTES: dict[tuple[str, str], tuple[Action, Any, str]] = {}
# Needs an account, and answers 401 without one, whatever the address and body
SIGNED_IN: set[tuple[str, str]] = {
    ("GET", "/institutions"),
    ("POST", "/institutions"),
    ("GET", "/me/learner-profile"),
    ("PUT", "/me/learner-profile"),
}
PUBLIC: set[tuple[str, str]] = {("GET", "/lists")}
