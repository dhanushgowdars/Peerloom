"""Opt-in discovery, contacts, private pairs, blocking and reports."""

import uuid
from collections.abc import Callable
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy.orm import Session

from app import clock
from app.accounts import service as accounts
from app.accounts.service import Account
from app.db import Db
from app.deps import AppSettings, CurrentUser
from app.discovery.schemas import SharedTime
from app.network import contacts, safety, service
from app.network import schemas as s
from app.network.matching import PARTS, Note
from app.network.models import Contact, DiscoverySkill
from app.network.pool import Scope
from app.network.service import Results
from app.ratelimit import count_attempt
from app.retry import RetryingRoute
from app.schemas import PersonRef, SkillRef

router = APIRouter(tags=["network"], route_class=RetryingRoute)

NOT_IN_DISCOVERY = "No longer in discovery"


def _offered(settings: AppSettings, user: CurrentUser) -> None:
    """After sign-in, so that a stranger learns nothing about this server."""
    service.check_available(settings.discovery)


def _counted(limit: str) -> Callable[..., None]:
    """Limit one account, whichever browser it uses.

    It finds the account by itself, so that a request never holds two connections.
    """

    def check(request: Request, settings: AppSettings) -> None:
        with request.app.state.session_factory() as session:
            token = request.cookies.get(settings.session_cookie)
            user = accounts.find_session_user(session, token) if token else None
        if user:
            count_attempt(request, limit, str(user.id))

    return check


Offered = [Depends(_offered)]


# --- My profile -------------------------------------------------------------------------


def _skills(rows: list[DiscoverySkill]) -> list[s.PublishedSkillOut]:
    return [s.PublishedSkillOut.model_validate(row) for row in rows]


def _discovery(db: Session, user: Account, available: bool) -> s.DiscoveryOut:
    profile = service.find_profile(db, user.id)
    if profile is None:
        return s.DiscoveryOut(
            on=False,
            available=available,
            public_name=user.display_name,
            show=s.Show(**dict.fromkeys(s.Show.model_fields, False)),
            usual_times=[],
            skills=[],
        )
    return s.DiscoveryOut(
        on=True,
        available=available,
        public_name=profile.public_name,
        show=s.Show(**{name: getattr(profile, f"show_{name}") for name in s.Show.model_fields}),
        usual_times=profile.usual_times,
        skills=_skills(service.list_skills(db, user.id)),
    )


@router.get("/me/discovery")
def get_discovery(user: CurrentUser, db: Db, settings: AppSettings) -> s.DiscoveryOut:
    """What people outside your communities can see. Off until you switch it on."""
    return _discovery(db, user, settings.discovery)


@router.put("/me/discovery", dependencies=Offered)
def publish(
    body: s.DiscoveryIn, user: CurrentUser, db: Db, settings: AppSettings
) -> s.DiscoveryOut:
    """Switch discovery on, or replace everything that it shows."""
    service.publish(db, user, **body.model_dump())
    return _discovery(db, user, settings.discovery)


@router.delete("/me/discovery", status_code=204)
def withdraw_profile(user: CurrentUser, db: Db) -> None:
    """Switch discovery off at once. Waiting contacts are closed, and your pairs stay."""
    # Allowed even when the server no longer offers discovery, because leaving always works.
    service.withdraw_profile(db, user)


# --- Finding people ---------------------------------------------------------------------


def _usual(code: str) -> SharedTime:
    day, part = code.split("_")
    start, end = PARTS[part]
    return SharedTime(
        weekday=int(day),
        start=f"{start // 60:02}:00",
        end=f"{end // 60 % 24:02}:00",
        minutes=end - start,
    )


def _reason(results: Results, note: Note) -> s.FoundReasonOut:
    return s.FoundReasonOut.model_validate(
        {
            "code": note.code,
            "skills": [SkillRef.model_validate(results.skills[id_]) for id_ in note.skills],
            "levels": note.levels,
            "times": [_usual(code) for code in note.times],
            "languages": note.languages,
        }
    )


@router.get("/discover", dependencies=[Depends(_counted("discovery_search")), *Offered])
def search(
    user: CurrentUser,
    db: Db,
    scope: Scope = "worldwide",
    relationship: s.Relation = "any",
    skill_id: uuid.UUID | None = None,
    language: Annotated[s.LanguageCode | None, Query()] = None,
    page: Annotated[int, Query(ge=1, le=service.PAGES)] = 1,
) -> s.FoundOut:
    """People who also switched discovery on, best first, with reasons."""
    results = service.search(
        db,
        user,
        scope=scope,
        relationship=relationship,
        skill_id=skill_id,
        language=language,
        page=page,
    )
    now = clock.now()
    return s.FoundOut(
        items=[
            s.FoundPersonOut(
                person=PersonRef(id=item.person, display_name=results.names[item.person]),
                relationship=item.relationship,
                exchange=item.exchange,
                wanted=SkillRef.model_validate(results.skills[item.wanted]),
                reasons=[_reason(results, note) for note in item.reasons],
                warnings=[_reason(results, note) for note in item.warnings],
                local_time_difference=service.minutes_ahead(user, results.people[item.person], now),
                country_code=results.people[item.person].facts.country_code,
            )
            for item in results.items
            if item.person in results.names  # Otherwise they left a moment ago.
        ],
        pool_limited=results.limited,
        more=results.more,
        wider=results.wider,
        time_zone=user.time_zone,
    )


@router.get("/discover/{public_id}", dependencies=[Depends(_counted("discovery_view")), *Offered])
def view(public_id: uuid.UUID, user: CurrentUser, db: Db) -> s.PublicPersonOut:
    """What one person chose to show."""
    found = service.view(db, user, public_id)
    facts = found.facts
    between = contacts.current(db, user.id, found.profile.user_id)
    if between and between.created_at < found.profile.created_at:
        between = None  # They came back under a new name. An old contact would show who it is.
    return s.PublicPersonOut(
        person=PersonRef(id=public_id, display_name=found.profile.public_name),
        skills=_skills(found.skills),
        languages=[s.SpokenOut(code=c, comfort=how) for c, how in facts.languages.items()] or None,
        country_code=facts.country_code,
        city=facts.city,
        institution=facts.institution,
        department=facts.department,
        usual_times=found.profile.usual_times,
        contact=_contacts(db, user, [between])[0] if between else None,
    )


# --- Contacts and pairs -----------------------------------------------------------------


def _contacts(db: Session, user: Account, rows: list[Contact]) -> list[s.ContactOut]:
    others = {row.id: row.recipient_id if row.sender_id == user.id else row.sender_id
              for row in rows}  # fmt: skip
    profiles = service.visible_profiles(db, user, set(others.values()))
    partners: dict[uuid.UUID, Any] = {}
    if any(row.space_id for row in rows):
        partners = {
            mine.space_id: theirs
            for mine, theirs in accounts.list_pairs(db, user.id, also_left=True)
        }
    items = []
    for row in rows:
        status = contacts.status_now(row)
        profile = profiles.get(others[row.id])
        # Gone, blocked and back under a new id look the same: only the contact itself is left.
        person = PersonRef(id=row.id, display_name=NOT_IN_DISCOVERY)
        if status == "accepted" and row.space_id in partners:
            partner = partners[row.space_id]
            person = PersonRef(
                id=partner.id,
                display_name=partner.user.display_name,
                portrait=partner.user.portrait,
            )
        elif profile and status != "closed" and profile.created_at <= row.created_at:
            person = PersonRef(id=profile.public_id, display_name=profile.public_name)
        items.append(
            s.ContactOut(
                id=row.id,
                i_sent=row.sender_id == user.id,
                person=person,
                skill=SkillRef.model_validate(row.skill),
                kind=row.kind,
                status=status,
                expires_at=row.expires_at,
                space_id=row.space_id,
            )
        )
    return items


@router.post("/contacts", status_code=201, dependencies=Offered)
def send_contact(body: s.ContactIn, user: CurrentUser, db: Db) -> s.ContactOut:
    """Ask someone to connect about one skill, with a set sentence. There is no free text."""
    return _contacts(db, user, [contacts.send(db, user, body.to, body.skill_id, body.kind)])[0]


@router.get("/contacts")
def list_contacts(user: CurrentUser, db: Db) -> s.ContactsOut:
    """The latest 100, sent and received."""
    return s.ContactsOut(items=_contacts(db, user, contacts.list_contacts(db, user.id)))


@router.post("/contacts/{contact_id}/accept", dependencies=Offered)
def accept_contact(contact_id: uuid.UUID, user: CurrentUser, db: Db) -> s.ContactOut:
    """Agree. You both get a private pair, and see each other's account names in it."""
    return _contacts(db, user, [contacts.accept(db, user, contact_id)])[0]


@router.post("/contacts/{contact_id}/decline")
def decline_contact(contact_id: uuid.UUID, user: CurrentUser, db: Db) -> s.ContactOut:
    return _contacts(db, user, [contacts.decline(db, user, contact_id)])[0]


@router.post("/contacts/{contact_id}/withdraw")
def withdraw_contact(contact_id: uuid.UUID, user: CurrentUser, db: Db) -> s.ContactOut:
    return _contacts(db, user, [contacts.withdraw(db, user, contact_id)])[0]


@router.get("/pairs")
def list_pairs(user: CurrentUser, db: Db) -> s.PairsOut:
    """The people you are connected with. Each pair is also a space."""
    return s.PairsOut(
        items=[
            s.PairOut(
                space_id=mine.space_id,
                my_membership_id=mine.id,
                partner=PersonRef(
                    id=theirs.id,
                    display_name=theirs.user.display_name,
                    portrait=theirs.user.portrait,
                ),
                since=mine.space.created_at,
                ended=theirs.status != "active",
            )
            for mine, theirs in accounts.list_pairs(db, user.id)
        ]
    )


# --- Safety -----------------------------------------------------------------------------


@router.post("/blocks", status_code=204)
def block(body: s.WhoIn, user: CurrentUser, db: Db) -> None:
    """Hide two people from each other, at once and both ways. The other person is not told."""
    other_id, name, me = safety.find_target(db, user, **body.model_dump())
    safety.block(db, user, other_id, name, in_discovery=me is None)


@router.get("/blocks")
def list_blocks(user: CurrentUser, db: Db) -> s.BlockedListOut:
    return s.BlockedListOut(
        items=[
            s.BlockedOut(id=row.id, name=row.seen_name or "Someone")
            for row in safety.list_blocks(db, user.id)
        ]
    )


@router.delete("/blocks/{block_id}", status_code=204)
def unblock(block_id: uuid.UUID, user: CurrentUser, db: Db) -> None:
    """You can see each other again. Nothing that was ended comes back."""
    safety.unblock(db, user.id, block_id)


@router.post("/reports", status_code=204, dependencies=[Depends(_counted("report"))])
def report(body: s.ReportIn, user: CurrentUser, db: Db) -> None:
    """Tell the person who runs the service. A copy of what you can see is kept with it."""
    who = body.model_dump(include=set(s.WhoIn.model_fields))
    other_id, name, me = safety.find_target(db, user, **who, to_report=True)
    safety.report(db, user, other_id, name, me, reason=body.reason, detail=body.detail)
    if body.also_block:
        safety.block(db, user, other_id, name, in_discovery=me is None)
