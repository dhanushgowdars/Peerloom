"""Every route of app/network, for the checks in test_permissions.py."""

from typing import Any

from app.permissions import Action

# Below /spaces/{space_id}: the action, a valid body, and the kind of thing the path names
SPACE_ROUTES: dict[tuple[str, str], tuple[Action, Any, str]] = {}
# Needs an account, and answers 401 without one, whatever the address and body
SIGNED_IN: set[tuple[str, str]] = {
    ("GET", "/me/discovery"),
    ("PUT", "/me/discovery"),
    ("DELETE", "/me/discovery"),
    ("GET", "/discover"),
    ("GET", "/discover/{public_id}"),
    ("GET", "/contacts"),
    ("POST", "/contacts"),
    ("POST", "/contacts/{contact_id}/accept"),
    ("POST", "/contacts/{contact_id}/decline"),
    ("POST", "/contacts/{contact_id}/withdraw"),
    ("GET", "/pairs"),
    ("GET", "/blocks"),
    ("POST", "/blocks"),
    ("DELETE", "/blocks/{block_id}"),
    ("POST", "/reports"),
}
PUBLIC: set[tuple[str, str]] = set()
