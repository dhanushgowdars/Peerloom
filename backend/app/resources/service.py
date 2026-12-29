"""Checked learning links, shared paths, and what people save, finish or attach."""

import uuid
from dataclasses import dataclass
from urllib.parse import urlencode

from sqlalchemy import ColumnElement, delete, func, or_, select
from sqlalchemy.orm import Session, joinedload

from app import clock
from app.accounts import service as accounts
from app.accounts.models import Membership
from app.activity import service as activity
from app.errors import Problem, not_found
from app.events.service import record
from app.profiles.models import Skill
from app.resources.models import PathStep, Resource, ResourceMark, SessionResource
from app.sessions import service as sessions

LANGUAGE_NAMES = {
    "ar": "Arabic", "bn": "Bengali", "de": "German", "es": "Spanish", "fr": "French",
    "hi": "Hindi", "id": "Indonesian", "it": "Italian", "ja": "Japanese", "kn": "Kannada",
    "ko": "Korean", "ml": "Malayalam", "mr": "Marathi", "pt": "Portuguese", "ru": "Russian",
    "ta": "Tamil", "te": "Telugu", "tr": "Turkish", "ur": "Urdu", "vi": "Vietnamese",
    "zh": "Chinese",
}  # fmt: skip
LEVEL_WORDS = ("beginner", "beginner", "intermediate", "advanced")


@dataclass(frozen=True)
class Shown:
    """A resource, with what the person asking said about it."""

    resource: Resource
    saved: bool
    finished: bool


def _marked(session: Session, user_id: uuid.UUID, rows: list[Resource]) -> list[Shown]:
    query = select(ResourceMark).where(
        ResourceMark.user_id == user_id, ResourceMark.resource_id.in_([r.id for r in rows])
    )
    marks = {m.resource_id: m for m in session.scalars(query)}
    return [
        Shown(
            row,
            saved=row.id in marks and marks[row.id].saved_at is not None,
            finished=row.id in marks and marks[row.id].finished_at is not None,
        )
        for row in rows
    ]


def _load(session: Session, *where: ColumnElement[bool]) -> list[Resource]:
    query = (
        select(Resource)
        .join(Resource.skill)
        .where(*where)
        .options(joinedload(Resource.skill))
        .order_by(func.lower(Skill.name), Resource.level_from, Resource.title, Resource.id)
    )
    return list(session.scalars(query))


def _saved_ids(user_id: uuid.UUID) -> ColumnElement[bool]:
    mine = select(ResourceMark.resource_id).where(
        ResourceMark.user_id == user_id, ResourceMark.saved_at.is_not(None)
    )
    return Resource.id.in_(mine)


def _skill_name(session: Session, user_id: uuid.UUID, skill_id: uuid.UUID) -> str:
    """A shared skill, or one that a community of this person added."""
    mine = select(Membership.space_id).where(
        Membership.user_id == user_id, Membership.status == "active"
    )
    query = select(Skill.name).where(
        Skill.id == skill_id, or_(Skill.space_id.is_(None), Skill.space_id.in_(mine))
    )
    name = session.scalar(query)
    if name is None:
        raise Problem(422, "unknown_skill", "This skill is not on your lists")
    return name


def search_url(skill: str, level: int | None, language: str | None) -> str:
    words = [skill]
    if level is not None:
        words.append(LEVEL_WORDS[level])
    words.append("tutorial")
    name = LANGUAGE_NAMES.get((language or "").split("-")[0])
    if name:
        words.append(f"in {name}")
    return "https://www.youtube.com/results?" + urlencode({"search_query": " ".join(words)})


def find(
    session: Session,
    user_id: uuid.UUID,
    *,
    skill_id: uuid.UUID | None,
    level: int | None,
    language: str | None,
    saved: bool,
) -> tuple[list[Shown], str | None]:
    """The list, and a web search for when nothing suits. Saved ones stay, even if retired."""
    where = [_saved_ids(user_id) if saved else Resource.retired.is_(False)]
    url = None
    if skill_id:
        url = search_url(_skill_name(session, user_id, skill_id), level, language)
        where.append(Resource.skill_id == skill_id)
    if level is not None:
        where += [Resource.level_from <= level, Resource.level_to >= level]
    if language:
        where.append(Resource.language == language)
    return _marked(session, user_id, _load(session, *where)), url


def mark(
    session: Session,
    user_id: uuid.UUID,
    time_zone: str,
    id_: uuid.UUID,
    *,
    saved: bool,
    finished: bool,
) -> Shown:
    """Keep what the person says. Finished is never checked, and counts for XP once."""
    accounts.lock_users(session, {user_id})
    found = _load(session, Resource.id == id_)
    if not found:
        raise not_found()
    resource = found[0]
    row = session.get(ResourceMark, (user_id, id_))
    # A retired resource can only be changed by someone who already has it.
    attached = select(SessionResource.resource_id).where(SessionResource.resource_id == id_)
    if resource.retired and row is None and session.scalar(attached.limit(1)) is None:
        raise not_found()
    if not saved and not finished:
        if row:
            session.delete(row)
        session.flush()
        return Shown(resource, False, False)
    if row is None:
        row = ResourceMark(user_id=user_id, resource_id=id_)
        session.add(row)
    now = clock.now()
    newly_finished = finished and row.finished_at is None
    row.saved_at = (row.saved_at or now) if saved else None
    row.finished_at = (row.finished_at or now) if finished else None
    session.flush()
    if newly_finished:
        # Only the first time, because events are kept for ever and this can be switched freely.
        if not activity.has_finished(session, user_id, id_):
            record(session, "resource.finished", actor_id=user_id, subject_id=id_)
        activity.award_resource(session, user_id, time_zone, id_, resource.skill_id)
    return Shown(resource, saved, finished)


# --- Paths ------------------------------------------------------------------------------


@dataclass(frozen=True)
class Step:
    position: int
    title: str
    do_together: str
    resource: Shown


@dataclass(frozen=True)
class Path:
    path: str
    title: str
    skill: Skill
    steps: list[Step]


def list_paths(session: Session, user_id: uuid.UUID) -> list[Path]:
    rows = list(
        session.scalars(select(PathStep).order_by(PathStep.path, PathStep.position, PathStep.id))
    )
    shown = {
        s.resource.id: s
        for s in _marked(
            session, user_id, _load(session, Resource.id.in_([r.resource_id for r in rows]))
        )
    }
    names = {
        s.id: s
        for s in session.scalars(select(Skill).where(Skill.id.in_([r.skill_id for r in rows])))
    }
    paths: dict[str, Path] = {}
    for row in rows:
        path = paths.setdefault(row.path, Path(row.path, row.path_title, names[row.skill_id], []))
        path.steps.append(Step(row.position, row.title, row.do_together, shown[row.resource_id]))
    return list(paths.values())


# --- In a session -----------------------------------------------------------------------


def _attached(session: Session, session_id: uuid.UUID) -> list[uuid.UUID]:
    query = select(SessionResource.resource_id).where(SessionResource.session_id == session_id)
    return list(session.scalars(query.order_by(SessionResource.position)))


def session_resources(session: Session, me: Membership, session_id: uuid.UUID) -> list[Shown]:
    sessions.get_session(session, me, session_id)
    ids = _attached(session, session_id)
    by_id = {r.id: r for r in _load(session, Resource.id.in_(ids))}
    return _marked(session, me.user_id, [by_id[i] for i in ids])


def set_session_resources(
    session: Session, me: Membership, session_id: uuid.UUID, ids: list[uuid.UUID]
) -> list[Shown]:
    """Replace the list. Anyone in the session may, until it is cancelled."""
    row = sessions.get_session(session, me, session_id, lock=True)
    if row.status == "cancelled":
        raise Problem(409, "already_cancelled", "This session is cancelled")
    wanted = list(dict.fromkeys(ids))
    kept = set(_attached(session, session_id))
    known = {
        r.id
        for r in _load(
            session,
            Resource.id.in_(wanted),
            or_(Resource.retired.is_(False), Resource.id.in_(kept), _saved_ids(me.user_id)),
        )
    }
    if set(wanted) - known:
        raise Problem(422, "unknown_resource", "One of these resources is not on the list")
    session.execute(delete(SessionResource).where(SessionResource.session_id == session_id))
    session.add_all(
        SessionResource(session_id=session_id, resource_id=id_, position=position)
        for position, id_ in enumerate(wanted)
    )
    session.flush()
    return session_resources(session, me, session_id)
