"""Guests, who each get a private copy of the sample."""

from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request, Response

from app.accounts import service as accounts
from app.accounts.routes import _sign_in
from app.db import Db
from app.deps import AppSettings, CurrentUser
from app.errors import Problem, not_found
from app.guests import schemas as s
from app.guests import service
from app.guests.scenarios import SCENARIOS, make_profile
from app.ratelimit import by_address
from app.schemas import PersonRef, TimeZone
from app.settings import Settings
from app.videos.service import tidy_quietly

router = APIRouter(tags=["guests"])


def _guests_welcome(settings: AppSettings) -> None:
    if not settings.guest_mode:
        raise not_found()


Welcome = Depends(_guests_welcome)


@router.get("/demo/scenarios")
def list_scenarios(settings: AppSettings) -> s.ScenariosOut:
    """The situations that a guest can choose from."""
    if not settings.guest_mode:
        return s.ScenariosOut(available=False, guests_only=False, items=[])
    # Without discovery there is nobody abroad to find.
    items = [i for i in SCENARIOS if settings.discovery or i.code != "international"]
    return s.ScenariosOut(available=True, guests_only=settings.guests_only, items=items)


@router.get("/demo/profile", dependencies=[Welcome])
def get_profile(
    scenario: s.ScenarioCode,
    variant: Annotated[s.Variant, Query(description="The next number is another person")] = 0,
    time_zone: TimeZone = "Asia/Kolkata",
) -> s.GuestProfile:
    """A complete invented profile. The same scenario and variant always give the same one."""
    return make_profile(scenario, variant, time_zone)


def _enter(
    request: Request, response: Response, db: Db, settings: Settings, profile: s.GuestProfile
) -> s.GuestEntered:
    user, copy = service.enter(db, profile)
    signed_in = _sign_in(request, response, db, settings, user)
    id_, name, portrait = copy.named()
    service.check_room(db)
    return s.GuestEntered(
        user=signed_in.user,
        csrf_token=signed_in.csrf_token,
        space_id=copy.space_id,
        partner=PersonRef(id=id_, display_name=name, portrait=portrait),
    )


@router.post(
    "/auth/guest",
    status_code=201,
    dependencies=[Welcome, Depends(by_address("guest_address"))],
)
def enter(
    body: s.GuestProfile, request: Request, response: Response, db: Db, settings: AppSettings
) -> s.GuestEntered:
    """Enter as a guest, without an account. Everything is private, and is deleted afterwards."""
    # In its own transactions, before this request uses the database itself
    service.remove_expired(request.app.state.session_factory, service.REMOVED_AT_ONCE)
    tidy_quietly(request.app.state.session_factory)
    token = request.cookies.get(settings.session_cookie)
    if token and (earlier := accounts.find_session_user(db, token)):
        if not earlier.is_sample:
            raise Problem(409, "signed_in", "Sign out first, to try Peerloom as a guest")
        service.leave(db, earlier)  # Nobody could open that copy again.
    return _enter(request, response, db, settings, body)


@router.post(
    "/demo/reset",
    status_code=201,
    dependencies=[Welcome, Depends(by_address("guest_reset_address"))],
)
def reset(
    request: Request, response: Response, db: Db, settings: AppSettings, user: CurrentUser
) -> s.GuestEntered:
    """Delete this guest's copy, and make the same one again. The old token stops working."""
    if user.sandbox_id is None:
        raise Problem(403, "not_a_guest", "Only guests can do this")
    profile = service.leave(db, user)
    if profile is None:  # Pressed twice
        raise Problem(409, "try_again", "This was just reset. Load the page again.")
    return _enter(request, response, db, settings, profile)


@router.post("/demo/answer", status_code=204, dependencies=[Welcome])
def answer(body: s.AnswerIn, user: CurrentUser, db: Db) -> None:
    """Let the invented person accept, or confirm that a session took place.

    Nobody is really there, so an interface must say that this is a simulation.
    """
    service.answer(db, user, body.what, body.id)
