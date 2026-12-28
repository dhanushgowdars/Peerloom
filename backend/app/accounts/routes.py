import uuid
from dataclasses import asdict
from typing import Annotated

from fastapi import APIRouter, Depends, Request, Response

from app import idempotency, security
from app.accounts import schemas as s
from app.accounts import service
from app.accounts.models import Membership, User
from app.db import Db
from app.deps import AppSettings, CurrentUser, require
from app.discovery import service as discovery
from app.errors import not_found
from app.permissions import Action
from app.profiles import service as profiles
from app.ratelimit import by_address, client_address, count_attempt, forget_attempts
from app.schemas import Cursor, Limit, Page
from app.sessions import asking
from app.sessions import service as sessions
from app.settings import Settings

router = APIRouter()

Viewer = Annotated[Membership, Depends(require(Action.VIEW_SPACE))]
Self_ = Annotated[Membership, Depends(require(Action.EDIT_OWN_PROFILE))]
InviteManager = Annotated[Membership, Depends(require(Action.MANAGE_INVITES))]
MemberManager = Annotated[Membership, Depends(require(Action.MANAGE_MEMBERS))]
SpaceManager = Annotated[Membership, Depends(require(Action.MANAGE_SPACE))]
Leaver = Annotated[Membership, Depends(require(Action.LEAVE_SPACE))]


# --- Accounts ---------------------------------------------------------------------------


def _sign_in(
    request: Request, response: Response, db: Db, settings: Settings, user: User
) -> s.SessionOut:
    """Start a new session, and end any that this browser already had."""
    if old := request.cookies.get(settings.session_cookie):
        service.end_session(db, old)
    token = service.start_session(db, user, settings.session_days)
    response.set_cookie(
        settings.session_cookie,
        token,
        max_age=settings.session_days * 86400,
        httponly=True,
        secure=settings.is_production,
        samesite="lax",
        path="/",
    )
    return s.SessionOut(user=s.UserOut.model_validate(user), csrf_token=security.csrf_token(token))


@router.post(
    "/auth/register",
    status_code=201,
    tags=["accounts"],
    dependencies=[Depends(by_address("register_address"))],
)
def register(
    body: s.RegisterIn, request: Request, response: Response, db: Db, settings: AppSettings
) -> s.SessionOut:
    user = service.register(db, **body.model_dump())
    return _sign_in(request, response, db, settings, user)


@router.post(
    "/auth/sign-in", tags=["accounts"], dependencies=[Depends(by_address("sign_in_address"))]
)
def sign_in(
    body: s.SignInIn, request: Request, response: Response, db: Db, settings: AppSettings
) -> s.SessionOut:
    address = client_address(request)
    count_attempt(request, "sign_in_account", body.email)
    count_attempt(request, "sign_in_account_address", body.email, address)
    user = service.check_sign_in(db, email=body.email, password=body.password)
    forget_attempts(db, "sign_in_account_address", body.email, address)
    return _sign_in(request, response, db, settings, user)


@router.post("/auth/demo", tags=["accounts"], dependencies=[Depends(by_address("demo_address"))])
def demo(
    body: s.DemoIn, request: Request, response: Response, db: Db, settings: AppSettings
) -> s.SessionOut:
    """Enter the sample space as a member or an organiser. Works in demo mode only."""
    if not settings.demo_mode:
        raise not_found()
    return _sign_in(request, response, db, settings, service.find_demo_user(db, body.role))


@router.post("/auth/sign-out", status_code=204, tags=["accounts"])
def sign_out(
    request: Request, response: Response, db: Db, settings: AppSettings, user: CurrentUser
) -> None:
    service.end_session(db, request.cookies[settings.session_cookie])
    response.delete_cookie(
        settings.session_cookie, secure=settings.is_production, httponly=True, samesite="lax"
    )


@router.get("/me", tags=["accounts"])
def get_me(request: Request, settings: AppSettings, user: CurrentUser) -> s.SessionOut:
    token = request.cookies[settings.session_cookie]
    return s.SessionOut(user=s.UserOut.model_validate(user), csrf_token=security.csrf_token(token))


@router.patch("/me", tags=["accounts"])
def update_me(body: s.UserPatch, user: CurrentUser, db: Db) -> s.UserOut:
    service.update_user(db, user, body.model_dump(exclude_none=True))
    return s.UserOut.model_validate(user)


# --- Spaces -----------------------------------------------------------------------------


def _space(membership: Membership) -> s.SpaceOut:
    space = membership.space
    return s.SpaceOut(
        id=space.id,
        name=space.name,
        time_zone=space.time_zone,
        is_sample=space.is_sample,
        my_role=membership.role,
        my_membership_id=membership.id,
    )


@router.get("/spaces", tags=["spaces"])
def list_spaces(user: CurrentUser, db: Db) -> s.SpacesOut:
    return s.SpacesOut(items=[_space(m) for m in service.list_my_memberships(db, user.id)])


@router.post("/spaces", status_code=201, tags=["spaces"])
def create_space(body: s.SpaceIn, user: CurrentUser, db: Db) -> s.SpaceOut:
    return _space(service.create_space(db, user, **body.model_dump()))


@router.post(
    "/invites/accept", tags=["spaces"], dependencies=[Depends(by_address("invite_address"))]
)
def accept_invite(body: s.AcceptIn, user: CurrentUser, db: Db) -> s.SpaceOut:
    return _space(service.accept_invite(db, user, body.code))


@router.get("/spaces/{space_id}", tags=["spaces"])
def get_space(me: Viewer) -> s.SpaceOut:
    return _space(me)


@router.patch("/spaces/{space_id}", tags=["spaces"])
def update_space(body: s.SpacePatch, me: SpaceManager, db: Db) -> s.SpaceOut:
    service.update_space(db, me, body.model_dump(exclude_none=True))
    return _space(me)


@router.get("/spaces/{space_id}/me", tags=["profile"])
def get_membership(me: Self_) -> s.MembershipOut:
    return s.MembershipOut.model_validate(me)


@router.patch("/spaces/{space_id}/me", tags=["profile"])
def update_membership(body: s.MembershipPatch, me: Self_, db: Db) -> s.MembershipOut:
    service.update_membership(db, me, body.model_dump())
    return s.MembershipOut.model_validate(me)


# --- Members ----------------------------------------------------------------------------


def _member(membership: Membership) -> s.MemberOut:
    return s.MemberOut(
        id=membership.id, display_name=membership.user.display_name, role=membership.role
    )


@router.get("/spaces/{space_id}/members", tags=["members"])
def list_members(me: Viewer, db: Db, limit: Limit = 50, cursor: Cursor = None) -> Page[s.MemberOut]:
    members, more = service.list_members(db, me.space_id, limit, cursor)
    return Page(items=[_member(m) for m in members], next_cursor=more)


@router.patch("/spaces/{space_id}/members/{membership_id}", tags=["members"])
def change_role(membership_id: uuid.UUID, body: s.RoleIn, me: MemberManager, db: Db) -> s.MemberOut:
    return _member(service.change_role(db, me, membership_id, body.role))


@router.get("/spaces/{space_id}/members/{membership_id}/leaving-preview", tags=["members"])
def preview_leaving(membership_id: uuid.UUID, me: Leaver, db: Db) -> s.LeavingOut:
    """What ending a membership would do to coming sessions. Counts only, never who or what."""
    leaver = service.find_leaver(db, me, membership_id)
    return s.LeavingOut(
        **asdict(sessions.preview_leaving(db, leaver.id)),
        requests_closed=asking.count_waiting(db, leaver.id),
    )


@router.delete("/spaces/{space_id}/members/{membership_id}", status_code=204, tags=["members"])
def end_membership(membership_id: uuid.UUID, me: Leaver, db: Db) -> None:
    """Leave the space, or remove someone else as an organiser.

    This also deletes the skills, goals, free time and suggestions that the person had in this
    space. Their coming sessions are cancelled, their seats are given up, and requests that are
    waiting are closed. It cannot be undone, so an interface must show the preview and ask for
    confirmation first.
    """
    leaver = service.end_membership(db, me, membership_id)
    asking.close_all(db, me, leaver)
    sessions.withdraw_from_all(db, me, leaver)
    idempotency.forget(db, leaver)
    profiles.delete_profile(db, membership_id)
    discovery.forget(db, membership_id)


# --- Invites ----------------------------------------------------------------------------


@router.get("/spaces/{space_id}/invites", tags=["invites"])
def list_invites(me: InviteManager, db: Db) -> s.InvitesOut:
    """Invites that still work. Their codes cannot be shown again."""
    invites = service.list_invites(db, me.space_id)
    return s.InvitesOut(items=[s.InviteOut.model_validate(i) for i in invites])


@router.post("/spaces/{space_id}/invites", status_code=201, tags=["invites"])
def create_invite(body: s.InviteIn, me: InviteManager, db: Db) -> s.NewInviteOut:
    invite, code = service.create_invite(db, me, **body.model_dump())
    return s.NewInviteOut(**s.InviteOut.model_validate(invite).model_dump(), code=code)


@router.delete("/spaces/{space_id}/invites/{invite_id}", status_code=204, tags=["invites"])
def cancel_invite(invite_id: uuid.UUID, me: InviteManager, db: Db) -> None:
    service.cancel_invite(db, me, invite_id)
