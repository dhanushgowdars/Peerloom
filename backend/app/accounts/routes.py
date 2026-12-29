import uuid
from dataclasses import asdict
from typing import Annotated

from fastapi import APIRouter, Depends, Request, Response

from app import security
from app.accounts import lifecycle, service
from app.accounts import schemas as s
from app.accounts.leaving import leave
from app.accounts.models import Membership, User
from app.db import Db
from app.deps import AppSettings, CurrentUser, require
from app.erasure import forget_person
from app.errors import Problem, not_found
from app.guests import service as guests
from app.permissions import Action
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


def _set_cookie(response: Response, settings: Settings, name: str, value: str, days: int) -> None:
    response.set_cookie(
        name,
        value,
        max_age=days * 86400,
        httponly=True,
        secure=settings.is_production,
        samesite="lax",
        path="/",
    )


def _delete_cookie(response: Response, settings: Settings, name: str) -> None:
    response.delete_cookie(name, secure=settings.is_production, httponly=True, samesite="lax")


def _count_password_check(request: Request, settings: AppSettings) -> None:
    """Limit guesses by someone who has found a browser that is signed in."""
    count_attempt(request, "password_check", request.cookies.get(settings.session_cookie, ""))


PasswordChecked = [Depends(_count_password_check)]


def _sign_in(
    request: Request, response: Response, db: Db, settings: Settings, user: User
) -> s.SignedInOut:
    """Start a new session, and end any that this browser already had."""
    if old := request.cookies.get(settings.session_cookie):
        service.end_session(db, old)
    token = service.start_session(db, user, settings.session_days)
    _set_cookie(response, settings, settings.session_cookie, token, settings.session_days)
    known = request.cookies.get(settings.device_cookie)
    if not user.is_sample and not lifecycle.is_known_device(db, user.email, known):
        device = lifecycle.remember_device(db, user)
        _set_cookie(response, settings, settings.device_cookie, device, lifecycle.DEVICE_DAYS)
    return s.SignedInOut(user=s.UserOut.model_validate(user), csrf_token=security.csrf_token(token))


@router.post(
    "/auth/register",
    status_code=201,
    tags=["accounts"],
    dependencies=[Depends(by_address("register_address"))],
)
def register(
    body: s.RegisterIn, request: Request, response: Response, db: Db, settings: AppSettings
) -> s.SignedInOut:
    if settings.guests_only:
        raise Problem(403, "guests_only", "This is a demonstration. Try it as a guest.")
    user = service.register(db, **body.model_dump())
    return _sign_in(request, response, db, settings, user)


@router.post(
    "/auth/sign-in", tags=["accounts"], dependencies=[Depends(by_address("sign_in_address"))]
)
def sign_in(
    body: s.SignInIn, request: Request, response: Response, db: Db, settings: AppSettings
) -> s.SignedInOut:
    address = client_address(request)
    device = request.cookies.get(settings.device_cookie)
    with request.app.state.session_factory() as session:
        known = lifecycle.is_known_device(session, body.email, device)
    if known:
        # Strangers cannot use up this allowance, so they cannot keep the owner out.
        count_attempt(request, "sign_in_known_device", body.email, device or "")
    else:
        count_attempt(request, "sign_in_account", body.email)
        count_attempt(request, "sign_in_account_address", body.email, address)
    user = service.check_sign_in(db, email=body.email, password=body.password)
    if settings.guests_only and not user.is_sample:
        raise Problem(403, "guests_only", "This is a demonstration. Try it as a guest.")
    forget_attempts(db, "sign_in_account_address", body.email, address)
    forget_attempts(db, "sign_in_known_device", body.email, device or "")
    return _sign_in(request, response, db, settings, user)


@router.post("/auth/demo", tags=["accounts"], dependencies=[Depends(by_address("demo_address"))])
def demo(
    body: s.DemoIn, request: Request, response: Response, db: Db, settings: AppSettings
) -> s.SignedInOut:
    """Enter the sample space as a member or an organiser. Works in demo mode only."""
    if not settings.demo_mode:
        raise not_found()
    return _sign_in(request, response, db, settings, service.find_demo_user(db, body.role))


@router.post("/auth/sign-out", status_code=204, tags=["accounts"])
def sign_out(
    request: Request, response: Response, db: Db, settings: AppSettings, user: CurrentUser
) -> None:
    service.end_session(db, request.cookies[settings.session_cookie])
    _delete_cookie(response, settings, settings.session_cookie)


@router.post("/auth/sign-out-others", tags=["accounts"])
def sign_out_others(
    request: Request, response: Response, db: Db, settings: AppSettings, user: CurrentUser
) -> s.SignedInOut:
    """Sign out every other browser. This one stays signed in, with a new token."""
    lifecycle.sign_out_everywhere(db, user)
    return _sign_in(request, response, db, settings, user)


@router.get("/me", tags=["accounts"])
def get_me(request: Request, settings: AppSettings, user: CurrentUser, db: Db) -> s.MeOut:
    guest = guests.guest_of(db, user)
    return s.MeOut(
        user=s.UserOut.model_validate(user),
        csrf_token=security.csrf_token(request.cookies[settings.session_cookie]),
        guest=s.GuestOut.model_validate(guest) if guest else None,
    )


@router.patch("/me", tags=["accounts"])
def update_me(body: s.UserPatch, user: CurrentUser, db: Db) -> s.UserOut:
    service.update_user(db, user, body.model_dump(exclude_none=True))
    return s.UserOut.model_validate(user)


@router.post("/me/password", tags=["accounts"], dependencies=PasswordChecked)
def change_password(
    body: s.PasswordIn,
    request: Request,
    response: Response,
    user: CurrentUser,
    db: Db,
    settings: AppSettings,
) -> s.SignedInOut:
    """Change your password. Every other browser is signed out, and this one gets a new token."""
    lifecycle.change_password(db, user, body.current_password, body.new_password)
    return _sign_in(request, response, db, settings, user)


@router.post("/me/email", tags=["accounts"], dependencies=PasswordChecked)
def change_email(
    body: s.EmailIn,
    request: Request,
    response: Response,
    user: CurrentUser,
    db: Db,
    settings: AppSettings,
) -> s.SignedInOut:
    """Change the address you sign in with. It works at once, and is not checked by email."""
    lifecycle.change_email(db, user, body.current_password, body.email)
    return _sign_in(request, response, db, settings, user)


@router.get("/me/deletion-preview", tags=["accounts"])
def preview_deletion(user: CurrentUser, db: Db) -> s.DeletionOut:
    """What deleting your account would do, and what must be settled first."""
    total = {"sessions_cancelled": 0, "seats_given_up": 0, "people_affected": 0}
    requests_closed = 0
    left: list[s.SpaceRef] = []
    closed: list[s.SpaceRef] = []
    for me in lifecycle.my_memberships(db, user):
        for name, number in asdict(sessions.preview_leaving(db, me.id)).items():
            total[name] += number
        requests_closed += asking.count_waiting(db, me.id)
        (closed if service.is_alone(db, me) else left).append(s.SpaceRef.model_validate(me.space))
    needs = [s.SpaceRef.model_validate(space) for space in service.only_organiser_of(db, user)]
    return s.DeletionOut(
        **total,
        requests_closed=requests_closed,
        needs_organiser=needs,
        spaces_left=left,
        spaces_closed=closed,
    )


@router.post("/me/delete", status_code=204, tags=["accounts"], dependencies=PasswordChecked)
def delete_account(
    body: s.DeleteAccountIn, response: Response, user: CurrentUser, db: Db, settings: AppSettings
) -> None:
    """Delete your account. It cannot be undone, so an interface must ask first.

    You leave every space, as if you had left each one. Your name, email, password and sign-ins
    are then erased. Past sessions stay for the other people, who see "Former member".
    """
    lifecycle.check_password(db, user, body.current_password)
    lifecycle.check_deletion(db, user)
    for me in lifecycle.my_memberships(db, user):
        try:
            leave(db, me, me.id, may_close=True)
        except Problem as problem:
            if problem.status == 404:  # Their membership ended while this was running.
                raise Problem(409, "try_again", "Something just changed. Try again.") from problem
            raise
    sessions.clear_links(db, user.id)
    lifecycle.erase(db, user)
    forget_person(db, user.id)
    _delete_cookie(response, settings, settings.session_cookie)
    _delete_cookie(response, settings, settings.device_cookie)


# --- Spaces -----------------------------------------------------------------------------


def _space(membership: Membership) -> s.SpaceOut:
    space = membership.space
    return s.SpaceOut(
        id=space.id,
        name=space.name,
        time_zone=space.time_zone,
        is_sample=space.is_sample,
        kind=space.kind,
        my_role=membership.role,
        my_membership_id=membership.id,
    )


@router.get("/spaces", tags=["spaces"])
def list_spaces(user: CurrentUser, db: Db) -> s.SpacesOut:
    """Your communities. Private pairs are in `GET /pairs`."""
    # Filtered here, because deleting an account must also find the pairs.
    mine = service.list_my_memberships(db, user.id)
    return s.SpacesOut(items=[_space(m) for m in mine if m.space.kind != "pair"])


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
    service.update_membership(db, me, body.model_dump(exclude_unset=True))
    return s.MembershipOut.model_validate(me)


# --- Members ----------------------------------------------------------------------------


def _member(membership: Membership) -> s.MemberOut:
    return s.MemberOut(
        id=membership.id,
        display_name=membership.user.display_name,
        portrait=membership.user.portrait,
        role=membership.role,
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
    leave(db, me, membership_id)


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
