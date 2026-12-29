"""Opt-in discovery: my own profile, searching, and looking at one person.

Accounts are locked in id order before contacts and blocks. Spaces and memberships come before
accounts, as everywhere else.
"""

import uuid
from dataclasses import dataclass, replace
from datetime import datetime
from typing import Any, Literal

from sqlalchemy import delete, func, or_, select, union, update
from sqlalchemy.orm import Session, joinedload

from app import clock
from app.about import service as about
from app.accounts import service as accounts
from app.accounts.service import Account
from app.errors import Problem, not_found
from app.network import matching, pool
from app.network.facts import Facts, my_languages, read_shown
from app.network.matching import Found, Someone
from app.network.models import Block, Contact, DiscoveryProfile, DiscoverySkill
from app.network.pool import Kind, Scope, Search
from app.profiles.models import Skill

PAGE = 20
PAGES = 5
Place = Literal["discovery", "community"]

# From wide to narrow, with the fact that each one compares
SCOPES: dict[Scope, str] = {
    "worldwide": "",
    "country": "country_code",
    "city": "city",
    "institution": "institution_id",
    "department": "department",
}


def hidden_from(session: Session, user_id: uuid.UUID, place: Place) -> set[uuid.UUID]:
    """Everyone this person blocked there, and everyone who blocked them. Never say which.

    A pair is part of "community", because account names are known in both.
    """
    here = Block.place.in_([place, "everywhere"])
    return set(
        session.scalars(
            union(
                select(Block.blocked_id).where(Block.blocker_id == user_id, here),
                select(Block.blocker_id).where(Block.blocked_id == user_id, here),
            )
        )
    )


def check_available(available: bool) -> None:
    if not available:
        raise Problem(403, "discovery_off", "This server does not offer discovery")


# --- My profile -------------------------------------------------------------------------


def find_profile(session: Session, user_id: uuid.UUID) -> DiscoveryProfile | None:
    query = select(DiscoveryProfile).where(DiscoveryProfile.user_id == user_id)
    return session.scalar(query.execution_options(populate_existing=True))


def require_profile(session: Session, user: Account) -> DiscoveryProfile:
    """Only people who can be found may look for others."""
    profile = find_profile(session, user.id)
    if profile is None:
        raise Problem(403, "discovery_closed", "Switch on discovery first")
    return profile


def list_skills(session: Session, user_id: uuid.UUID) -> list[DiscoverySkill]:
    query = (
        select(DiscoverySkill)
        .join(DiscoverySkill.skill)
        .where(DiscoverySkill.user_id == user_id)
        .options(joinedload(DiscoverySkill.skill))
        .order_by(DiscoverySkill.direction.desc(), func.lower(Skill.name), DiscoverySkill.id)
    )
    return list(session.scalars(query))


def _shared_skills(session: Session, ids: set[uuid.UUID]) -> dict[uuid.UUID, Skill]:
    query = select(Skill).where(Skill.id.in_(ids), Skill.space_id.is_(None))
    found = {skill.id: skill for skill in session.scalars(query)}
    if found.keys() != ids:
        # A community's own skill is unknown here, so that nothing is learned about it.
        raise Problem(422, "unknown_skill", "Choose a skill from the shared list")
    return found


def publish(
    session: Session,
    user: Account,
    *,
    public_name: str,
    show: dict[str, bool],
    usual_times: list[str],
    skills: list[dict[str, Any]],
) -> None:
    """Switch discovery on, or replace what is shown."""
    if user.is_sample and user.sandbox_id is None:
        # Every visitor shares this account, so one would speak for all.
        raise Problem(403, "sample_account", "Sample accounts can only use the sample space")
    accounts.lock_account(session, user)
    _shared_skills(session, {row["skill_id"] for row in skills})
    profile = find_profile(session, user.id)
    if profile is None:
        # Always a new public id, because the old one was deleted with the old profile
        profile = DiscoveryProfile(user_id=user.id, public_id=uuid.uuid4(), created_at=clock.now())
        session.add(profile)
    profile.public_name = public_name
    profile.usual_times = usual_times
    for name, shown in show.items():
        setattr(profile, f"show_{name}", shown)
    session.flush()
    session.execute(delete(DiscoverySkill).where(DiscoverySkill.user_id == user.id))
    session.add_all(DiscoverySkill(user_id=user.id, **row) for row in skills)
    session.flush()


def withdraw_profile(session: Session, user: Account) -> None:
    """Switch discovery off. Nothing of the profile is kept. Pairs stay until they are ended."""
    accounts.lock_account(session, user)
    session.execute(delete(DiscoveryProfile).where(DiscoveryProfile.user_id == user.id))
    close_waiting(session, user.id)


def close_waiting(session: Session, user_id: uuid.UUID, other_id: uuid.UUID | None = None) -> None:
    """Close waiting contacts in both directions. The caller has locked the account."""
    c = Contact
    query = update(c).where(
        c.status == "pending", or_(c.sender_id == user_id, c.recipient_id == user_id)
    )
    if other_id:
        query = query.where(or_(c.sender_id == other_id, c.recipient_id == other_id))
    session.execute(query.values(status="closed", answered_at=clock.now()))


# --- Searching --------------------------------------------------------------------------


@dataclass(frozen=True)
class Results:
    items: list[Found]
    people: dict[uuid.UUID, Someone]  # By public id
    names: dict[uuid.UUID, str]
    skills: dict[uuid.UUID, Skill]
    limited: bool
    more: bool
    wider: Scope | None


def _can_use(facts: Facts, scope: Scope) -> bool:
    return scope == "worldwide" or bool(getattr(facts, SCOPES[scope]))


def search(
    session: Session,
    user: Account,
    *,
    scope: Scope,
    relationship: str,
    skill_id: uuid.UUID | None,
    language: str | None,
    page: int,
) -> Results:
    profile = require_profile(session, user)
    facts = read_shown(session, {user.id}).get(user.id, Facts())
    # A filter needs the same field from the person who uses it.
    if not _can_use(facts, scope):
        raise Problem(409, "show_first", f"Add your {scope} and show it in discovery first")
    if language and not facts.languages:
        raise Problem(409, "show_first", "Add your languages and show them in discovery first")
    if skill_id:
        _shared_skills(session, {skill_id})
    moment = clock.now()
    me = pool.describe(
        profile.public_id,
        list_skills(session, user.id),
        replace(facts, languages=my_languages(session, user.id)),
        profile.usual_times,
        user.time_zone,
        pool.monday_of(moment),
        myself=True,
    )
    if relationship == "any" and not skill_id and not any(map(me.member.wants, me.member.learns)):
        relationship = "can_help"  # Someone who only teaches is looking for people to help.
    asked = Search(
        user_id=user.id,
        people=accounts.reachable(user),
        hidden=frozenset(hidden_from(session, user.id, "discovery")),
        me=me,
        shown=facts,
        scope=scope,
        language=language,
        moment=moment,
    )
    wanted = _wanted(me, relationship, skill_id)

    def run(search: Search) -> tuple[list[Found], dict[uuid.UUID, Someone], bool]:
        people, limited = pool.choose(session, search, wanted) if wanted else ({}, False)
        monday = pool.monday_of(moment)
        return matching.arrange(me, people, relationship, skill_id, monday), people, limited

    found, people, limited = run(asked)
    wider: Scope | None = None
    if not found:
        scopes = list(SCOPES)
        for other in reversed(scopes[: scopes.index(scope)]):
            if _can_use(facts, other) and run(replace(asked, scope=other))[0]:
                wider = other  # Offered, and never used by itself
                break
    items = found[(page - 1) * PAGE : page * PAGE]
    ids = {skill for item in items for note in item.reasons for skill in note.skills}
    return Results(
        items=items,
        people=people,
        names=_public_names(session, {item.person for item in items}),
        skills=_shared_skills(session, ids | {item.wanted for item in items}),
        limited=limited,
        more=page < PAGES and len(found) > page * PAGE,
        wider=wider,
    )


def _wanted(
    me: Someone, relationship: str, skill_id: uuid.UUID | None
) -> list[tuple[uuid.UUID, list[Kind]]]:
    """For each skill, the kinds of people to look for."""
    if relationship == "can_help":
        mine = [skill_id] if skill_id else sorted(me.member.teaches)
        return [(skill, ["can_help"]) for skill in mine if skill in me.member.teaches]
    skills = [skill_id] if skill_id else sorted(filter(me.member.wants, me.member.learns))
    found: list[tuple[uuid.UUID, list[Kind]]] = []
    for skill in skills:
        kinds: list[Kind] = [] if relationship == "together" else ["mentor"]
        if relationship in {"any", "together"} and skill in me.together:
            kinds.append("together")
        if kinds:
            found.append((skill, kinds))
    return found


def _public_names(session: Session, ids: set[uuid.UUID]) -> dict[uuid.UUID, str]:
    query = select(DiscoveryProfile.public_id, DiscoveryProfile.public_name)
    rows = session.execute(query.where(DiscoveryProfile.public_id.in_(ids)))
    return {public_id: name for public_id, name in rows}


def facts_in_pair(session: Session, user_id: uuid.UUID) -> about.Facts:
    """What a partner may see: what this person shows in discovery, and no more.

    They agreed to connect, not to show what they had hidden.
    """
    facts = read_shown(session, {user_id}).get(user_id, Facts())
    return about.Facts(
        institution_id=facts.institution_id,
        institution=facts.institution,
        department=facts.department,
        country_code=facts.country_code,
        city=facts.city,
        languages=facts.languages,
    )


def minutes_ahead(user: Account, someone: Someone, moment: datetime) -> int | None:
    if not someone.time_zone:
        return None
    theirs = matching.zone_offset(someone.time_zone, moment)
    return theirs - matching.zone_offset(user.time_zone, moment)


# --- One person -------------------------------------------------------------------------


def find_public(
    session: Session, user: Account, public_id: uuid.UUID, *, blocked_by_me: bool = False
) -> DiscoveryProfile:
    """Someone this person may see. Hidden, blocked, gone and unknown all look the same.

    With `blocked_by_me`, a person I blocked can still be found, in order to report them.
    """
    people = accounts.reachable(user).subquery("people")
    profile = session.scalar(
        select(DiscoveryProfile)
        .join(people, people.c.id == DiscoveryProfile.user_id)
        .where(DiscoveryProfile.public_id == public_id)
        .execution_options(populate_existing=True)
    )
    if blocked_by_me:
        mine = select(Block.blocker_id).where(
            Block.blocked_id == user.id, Block.place != "community"
        )
        hidden = set(session.scalars(mine))
    else:
        hidden = hidden_from(session, user.id, "discovery")
    if profile is None or profile.user_id in hidden:
        raise not_found()
    return profile


def visible_profiles(
    session: Session, user: Account, ids: set[uuid.UUID]
) -> dict[uuid.UUID, DiscoveryProfile]:
    """The profiles, by account, that this person may see among these accounts."""
    people = accounts.reachable(user).subquery("people")
    hidden = hidden_from(session, user.id, "discovery")
    query = (
        select(DiscoveryProfile)
        .join(people, people.c.id == DiscoveryProfile.user_id)
        .where(DiscoveryProfile.user_id.in_(ids - hidden))
    )
    return {profile.user_id: profile for profile in session.scalars(query)}


@dataclass(frozen=True)
class PublicPerson:
    profile: DiscoveryProfile
    skills: list[DiscoverySkill]
    facts: Facts


def view(session: Session, user: Account, public_id: uuid.UUID) -> PublicPerson:
    require_profile(session, user)
    profile = find_public(session, user, public_id)
    facts = read_shown(session, {profile.user_id}).get(profile.user_id, Facts())
    return PublicPerson(profile, list_skills(session, profile.user_id), facts)


# --- For activity (read only) -----------------------------------------------------------


@dataclass(frozen=True)
class ContactFacts:
    sender_id: uuid.UUID  # Users
    recipient_id: uuid.UUID
    skill_id: uuid.UUID


def contact_facts(session: Session, id_: uuid.UUID) -> ContactFacts:
    row = session.get_one(Contact, id_)
    return ContactFacts(row.sender_id, row.recipient_id, row.skill_id)


def public_names(session: Session, ids: set[uuid.UUID]) -> dict[uuid.UUID, tuple[uuid.UUID, str]]:
    """The public id and public name of those who are in search. Never an account name.

    Someone who switched discovery off and on again is left out if they have an older contact.
    Otherwise a notice about that contact would show who the new public person is.
    """
    c, profile = Contact, DiscoveryProfile
    older = select(c.id).where(
        or_(c.sender_id == profile.user_id, c.recipient_id == profile.user_id),
        c.created_at < profile.created_at,
    )
    query = select(profile).where(profile.user_id.in_(ids), ~older.exists())
    return {row.user_id: (row.public_id, row.public_name) for row in session.scalars(query)}
