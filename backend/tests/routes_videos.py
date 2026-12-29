"""Every route of app/videos, for the checks in test_permissions.py."""

from typing import Any

from app.permissions import Action

ATTACHED = "/sessions/{session_id}/videos"

# Below /spaces/{space_id}: the action, a valid body, and the kind of thing the path names
SPACE_ROUTES: dict[tuple[str, str], tuple[Action, Any, str]] = {
    ("GET", ATTACHED): (Action.READ_PRIVATE, None, "session"),
    ("PUT", ATTACHED): (Action.ANSWER, {"video_ids": []}, "session"),
}
# Needs an account, and answers 401 without one, whatever the address and body
SIGNED_IN: set[tuple[str, str]] = {
    ("GET", "/videos/search"),
    ("GET", "/videos/ideas"),
    ("GET", "/videos/mine"),
    ("PUT", "/videos/{video_id}/mark"),
}
PUBLIC: set[tuple[str, str]] = set()
