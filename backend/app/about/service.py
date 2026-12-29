"""What people say about themselves. Every field is optional, and nothing is ever guessed."""

import uuid
from collections.abc import Iterable, Mapping
from dataclasses import dataclass, field
from typing import Any

from sqlalchemy import Subquery, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.about.models import Institution, LearnerProfile
from app.accounts import service as accounts
from app.deps import CurrentUser
from app.errors import Problem
from app.events.service import record

MOST_FOUND = 10


# --- Institutions -----------------------------------------------------------------------


def find_institutions(session: Session, query: str) -> list[Institution]:
    """At most ten whose name or city holds every word. Those that start with it come first."""
    i = Institution
    words = query.lower().split()
    place = func.lower(func.concat_ws(" ", i.name, i.city))
    starts = func.lower(i.name).startswith(" ".join(words), autoescape=True)
    return list(
        session.scalars(
            select(i)
            .where(*(place.contains(word, autoescape=True) for word in words))
            .order_by(starts.desc(), func.lower(i.name), i.id)
            .limit(MOST_FOUND)
        )
    )


def _same_name(session: Session, name: str, country_code: str) -> Institution | None:
    i = Institution
    return session.scalar(
        select(i).where(func.lower(i.name) == func.lower(name), i.country_code == country_code)
    )


def add_institution(
    session: Session, user: CurrentUser, *, name: str, city: str | None, country_code: str
) -> Institution:
    """Add one to the list that everyone shares, or return it if it is there already."""
    name = " ".join(name.split())
    if found := _same_name(session, name, country_code):
        return found
    if user.is_sample or user.sandbox_id:
        # Everyone sees this list, so an invented person may not change it.
        raise Problem(403, "sample_account", "A demo account can only choose from the list")
    new_id = session.scalar(
        insert(Institution)
        .values(id=uuid.uuid4(), name=name, city=city, country_code=country_code)
        .on_conflict_do_nothing()
        .returning(Institution.id)
    )
    if new_id:
        record(session, "institution.added", actor_id=user.id, subject_id=new_id)
    row = _same_name(session, name, country_code)
    if row is None:
        raise Problem(409, "try_again", "Someone else was changing this. Try again.")
    return row


# --- One's own profile ------------------------------------------------------------------


@dataclass(frozen=True)
class MyProfile:
    """Everything, for the person themselves."""

    row: LearnerProfile
    institution: Institution | None


def _nothing(user_id: uuid.UUID) -> LearnerProfile:
    return LearnerProfile(
        user_id=user_id,
        languages=[],
        interests=[],
        study_styles=[],
        only_shared_language=False,
        show_in_communities=True,
    )


def get_profile(session: Session, user: CurrentUser) -> MyProfile:
    row = session.get(LearnerProfile, user.id) or _nothing(user.id)
    found = session.get(Institution, row.institution_id) if row.institution_id else None
    return MyProfile(row, found)


def _tell(session: Session, user: CurrentUser) -> None:
    if user.sandbox_id is None and not user.is_sample:
        record(session, "profile.updated", actor_id=user.id, subject_id=user.id)
        return
    # An event without a space is kept for ever, and nothing about a guest or a sample person
    # may be. They still get their points. Imported here because activity reads this module.
    from app.activity import service as activity

    activity.after_event(
        session, "profile.updated", actor_id=user.id, subject_id=user.id, space_id=None
    )


def replace_profile(
    session: Session, user: CurrentUser, portrait: str | None, values: dict[str, Any]
) -> MyProfile:
    accounts.lock_account(session, user)
    chosen = values["institution_id"]
    if chosen is not None and session.get(Institution, chosen) is None:
        raise Problem(422, "unknown_institution", "Choose an institution from the list, or add it")
    changed = accounts.set_portrait(user, portrait)
    row = session.get(LearnerProfile, user.id)
    if row is None:
        row = _nothing(user.id)
        session.add(row)
    changed = bool(accounts.apply_changes(row, values)) or changed
    session.flush()
    if changed:
        _tell(session, user)
    return get_profile(session, user)


# --- For matching, and for the member page ----------------------------------------------


@dataclass(frozen=True)
class Facts:
    """The part of a profile that members of someone's communities may see."""

    institution_id: uuid.UUID | None = None
    institution: str | None = None
    department: str | None = None
    semester: int | None = None
    country_code: str | None = None
    city: str | None = None
    languages: Mapping[str, str] = field(default_factory=dict)  # Code to comfort
    interests: tuple[str, ...] = ()
    meeting_preference: str | None = None


def facts_of(
    session: Session, user_ids: Iterable[uuid.UUID], *, myself: uuid.UUID | None = None
) -> dict[uuid.UUID, Facts]:
    """What may be shown about these people. Someone who hides it, or entered nothing, is absent.

    `myself` is the person asking, for whom their own hidden facts still count.
    """
    p = LearnerProfile
    rows = session.execute(  # Columns, not whole objects, because a space can have 500 people
        select(
            p.user_id, p.institution_id, Institution.name, p.department, p.semester,
            p.country_code, p.city, p.languages, p.interests, p.meeting_preference,
        )
        .outerjoin(Institution, Institution.id == p.institution_id)
        .where(p.user_id.in_(list(user_ids)), p.show_in_communities | (p.user_id == myself))
    )  # fmt: skip
    found = {
        user_id: Facts(
            institution_id, institution, department, semester, country, city,
            {spoken["code"]: spoken["comfort"] for spoken in languages},
            tuple(interests), meeting,
        )
        for (
            user_id, institution_id, institution, department, semester, country, city,
            languages, interests, meeting,
        ) in rows
    }  # fmt: skip
    return {id_: facts for id_, facts in found.items() if facts != Facts()}


def profile_columns() -> Subquery:
    """What everyone entered, as part of a larger query. For app/network only.

    The caller must leave out whatever a person does not show, before using anything here.
    """
    p = LearnerProfile
    return (
        select(
            p.user_id, p.languages, p.country_code, p.city, p.institution_id,
            Institution.name.label("institution"), p.department,
        )
        .outerjoin(Institution, Institution.id == p.institution_id)
        .subquery("profile")
    )  # fmt: skip


def languages_of(session: Session, user_id: uuid.UUID) -> dict[str, str]:
    """A person's own languages, for their own page only, whether or not they show them."""
    spoken = session.scalar(
        select(LearnerProfile.languages).where(LearnerProfile.user_id == user_id)
    )
    return {item["code"]: item["comfort"] for item in spoken or []}


def wants_only_shared_language(session: Session, user_id: uuid.UUID) -> bool:
    query = select(LearnerProfile.only_shared_language).where(LearnerProfile.user_id == user_id)
    return bool(session.scalar(query))


def has_languages(session: Session, user_id: uuid.UUID) -> bool:
    query = select(LearnerProfile.user_id).where(
        LearnerProfile.user_id == user_id, func.jsonb_array_length(LearnerProfile.languages) > 0
    )
    return session.scalar(query) is not None
