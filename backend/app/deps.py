"""Who is asking, and what they may do."""

import uuid
from collections.abc import Callable
from typing import Annotated

from fastapi import Depends, Header, Request

from app import security
from app.accounts import service as accounts
from app.accounts.models import Membership, User
from app.db import Db
from app.errors import Problem
from app.guests import service as guests
from app.permissions import Action, allowed
from app.settings import Settings

SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}


def current_settings(request: Request) -> Settings:
    settings: Settings = request.app.state.settings
    return settings


AppSettings = Annotated[Settings, Depends(current_settings)]


def current_user(
    request: Request,
    db: Db,
    settings: AppSettings,
    x_csrf_token: Annotated[str | None, Header()] = None,
) -> User:
    token = request.cookies.get(settings.session_cookie)
    user = accounts.find_session_user(db, token) if token else None
    # A demonstration never opens a real account, even if its database holds one.
    real = user is not None and settings.guests_only and not user.is_sample
    if token is None or user is None or real or not guests.still_open(db, user):
        raise Problem(401, "not_signed_in", "Sign in to continue")
    if request.method not in SAFE_METHODS and not security.tokens_match(
        x_csrf_token or "", security.csrf_token(token)
    ):
        raise Problem(403, "csrf_failed", "Reload the page and try again")
    if request.method not in SAFE_METHODS:
        guests.count_change(db, user)
    return user


CurrentUser = Annotated[User, Depends(current_user)]


def require(action: Action) -> Callable[..., Membership]:
    """Allow a space route only to members whose role permits the action.

    The space always comes from the membership this returns, never from the request body.
    """

    def check(request: Request, space_id: uuid.UUID, user: CurrentUser, db: Db) -> Membership:
        # Locking the member's own row makes their edits happen in turn, and stops an edit from
        # being saved after they have left or been removed.
        editing = action is Action.EDIT_OWN_PROFILE and request.method not in SAFE_METHODS
        membership = accounts.find_membership(db, user.id, space_id, lock=editing)
        if not allowed(membership.role, action):
            raise Problem(403, "not_allowed", "Only an organiser can do this")
        return membership

    check.action = action  # type: ignore[attr-defined]  # Read by the tests
    return check
