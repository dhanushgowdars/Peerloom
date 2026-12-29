"""Every route of app/resources, for the checks in test_permissions.py."""

from typing import Any

from app.permissions import Action

ATTACHED = "/sessions/{session_id}/resources"

# Below /spaces/{space_id}: the action, a valid body, and the kind of thing the path names
SPACE_ROUTES: dict[tuple[str, str], tuple[Action, Any, str]] = {
    ("GET", ATTACHED): (Action.READ_PRIVATE, None, "session"),
    ("PUT", ATTACHED): (Action.ANSWER, {"resource_ids": []}, "session"),
}
# Needs an account, and answers 401 without one, whatever the address and body
SIGNED_IN: set[tuple[str, str]] = {
    ("GET", "/resources"),
    ("PUT", "/resources/{resource_id}/mark"),
    ("GET", "/paths"),
}
PUBLIC: set[tuple[str, str]] = set()
