"""Videos found by YouTube: searching, keeping, and forgetting what may not be kept.

A search never holds a database transaction while it waits for YouTube. It holds one connection,
with a lock on these words, so that the same search is made once however many people press the
button. `YouTube.places` limits how many connections that can be.
"""

import hashlib
import logging
import unicodedata
import uuid
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from typing import Any
from urllib.parse import urlencode

from sqlalchemy import ColumnElement, Engine, delete, func, or_, select, text, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import OperationalError, SQLAlchemyError
from sqlalchemy.orm import Session, joinedload, sessionmaker

from app import clock
from app.accounts import service as accounts
from app.accounts.models import Membership
from app.errors import Problem, not_found
from app.profiles.models import Goal, MemberSkill
from app.resources.service import LANGUAGE_NAMES, LEVEL_WORDS
from app.sessions import service as sessions
from app.videos import limits
from app.videos.models import SessionVideo, Video, VideoMark, VideoSearch
from app.videos.schemas import State
from app.videos.youtube import Details, Failed, YouTube

SEARCH_KEPT = timedelta(days=7)
READ_AGAIN = timedelta(days=20)
# YouTube allows 30. The margin is for a day on which nobody opens Peerloom.
LONGEST_KEPT = timedelta(days=28)
IDEAS = 6

DETAILS = (
    "title", "channel", "thumbnail_url", "published_at", "seconds", "videos_inside", "language",
)  # fmt: skip
CLEARED: dict[str, Any] = {**dict.fromkeys(DETAILS), "read_at": None}
_REFRESHING = 7_300_020  # Any number, for a lock

log = logging.getLogger("peerloom")


# --- What is shown ----------------------------------------------------------------------------


@dataclass(frozen=True)
class Shown:
    """A video, with what the person asking said about it."""

    video: Video
    saved: bool
    finished: bool

    @property
    def url(self) -> str:
        page = "watch?v=" if self.video.kind == "video" else "playlist?list="
        return f"https://www.youtube.com/{page}{self.video.youtube_id}"

    @property
    def details(self) -> dict[str, Any]:
        """Empty when they are too old, even if nothing has cleared them yet."""
        read_at = self.video.read_at
        fresh = read_at is not None and read_at >= clock.now() - LONGEST_KEPT
        return {name: getattr(self.video, name) if fresh else None for name in DETAILS}


def _show(session: Session, user_id: uuid.UUID, ids: list[uuid.UUID]) -> list[Shown]:
    """These videos, in this order."""
    videos = {v.id: v for v in session.scalars(select(Video).where(Video.id.in_(ids)))}
    query = select(VideoMark).where(VideoMark.user_id == user_id, VideoMark.video_id.in_(ids))
    marks = {m.video_id: m for m in session.scalars(query)}
    return [
        Shown(
            videos[id_],
            saved=id_ in marks and marks[id_].saved_at is not None,
            finished=id_ in marks and marks[id_].finished_at is not None,
        )
        for id_ in ids
        if id_ in videos
    ]


# --- Searching ----------------------------------------------------------------------------------


@dataclass(frozen=True)
class Wanted:
    words: str
    level: str | None = None
    kind: str | None = None
    language: str | None = None  # Two letters, or zh-Hans and zh-Hant

    @property
    def text(self) -> str:
        """What YouTube is asked: the words, then the level and "tutorial" if not there yet.

        YouTube has no filter for a level, so this is only a hint.
        """
        if self.level is None:
            return self.words
        there = self.words.casefold()
        return " ".join([self.words, *(w for w in (self.level, "tutorial") if w not in there)])

    @property
    def url(self) -> str:
        name = LANGUAGE_NAMES.get((self.language or "").split("-")[0])
        words = f"{self.text} in {name}" if name else self.text
        return "https://www.youtube.com/results?" + urlencode({"search_query": words})

    @property
    def key(self) -> bytes:
        words = " ".join(unicodedata.normalize("NFKC", self.words).casefold().split())
        parts = (words, self.level or "", self.kind or "", self.language or "")
        return hashlib.sha256("\0".join(parts).encode()).digest()


@dataclass(frozen=True)
class Found:
    state: State
    items: list[Shown] = field(default_factory=list)
    read_at: datetime | None = None
    again_at: datetime | None = None


@contextmanager
def _alone(engine: Engine, number: int, *, wait: bool) -> Iterator[Session | None]:
    """Hold a lock that every process sees, between transactions too. None if it was not free."""
    with engine.connect() as connection, Session(connection, expire_on_commit=False) as session:
        try:
            if wait:
                session.execute(text("SET LOCAL lock_timeout = '10s'"))
                session.execute(select(func.pg_advisory_lock(number)))
                mine = True
            else:
                mine = bool(session.scalar(select(func.pg_try_advisory_lock(number))))
            session.commit()
        except OperationalError as error:
            if getattr(error.orig, "sqlstate", None) != "55P03":  # Waited too long
                raise
            session.rollback()
            mine = False
        if not mine:
            yield None
            return
        try:
            yield session
        finally:
            try:
                session.expunge_all()  # What was found stays readable after the rollback.
                session.rollback()
                session.execute(select(func.pg_advisory_unlock(number)))
                session.commit()
            except SQLAlchemyError:
                connection.invalidate()  # Closing the connection gives the lock back.


def _kept(session: Session, person: uuid.UUID, wanted: Wanted, age: timedelta) -> Found | None:
    row = session.get(VideoSearch, wanted.key, populate_existing=True)
    if row is None or row.read_at <= clock.now() - age:
        return None
    shown = _show(session, person, [uuid.UUID(id_) for id_ in row.video_ids])
    return Found("ok", [s for s in shown if s.details["title"]], row.read_at)


def search(
    engine: Engine,
    youtube: YouTube | None,
    person: uuid.UUID,
    wanted: Wanted,
    *,
    guest: bool,
    daily: int,
) -> Found:
    """Never fails because of YouTube: the state says what happened."""
    if youtube is None:
        return Found("off")
    with Session(engine) as session:
        if kept := _kept(session, person, wanted, SEARCH_KEPT):
            return kept
    found = Found("unavailable")
    if youtube.places.acquire(timeout=1):
        try:
            number = int.from_bytes(wanted.key[:8], signed=True)
            with _alone(engine, number, wait=True) as alone:
                if alone:
                    found = _ask(alone, youtube, person, wanted, guest=guest, daily=daily)
        finally:
            youtube.places.release()
    if found.state != "ok":
        # An older answer is better than none. `read_at` says how old it is.
        with Session(engine) as session:
            return _kept(session, person, wanted, LONGEST_KEPT) or found
    return found


def _ask(
    session: Session,
    youtube: YouTube,
    person: uuid.UUID,
    wanted: Wanted,
    *,
    guest: bool,
    daily: int,
) -> Found:
    """Ask YouTube, unless someone with the same words just did."""
    if kept := _kept(session, person, wanted, SEARCH_KEPT):
        return kept
    now = clock.now()
    if limits.paused(session, now):
        return Found("unavailable")
    ends = limits.day_ends(now)
    refused = limits.take(session, person, guest=guest, daily=daily, ends=ends)
    if refused:
        session.rollback()
        return Found(refused, again_at=ends)
    session.commit()  # Counted before the call, and no transaction is open during it.
    try:
        found = youtube.search(wanted.text, wanted.kind, wanted.language)
    except Failed as error:
        log.warning("YouTube did not search: %s", error.reason)
        if error.used_up:
            limits.use_up(session, ends)
        else:
            limits.failed(session, clock.now())
        session.commit()
        return Found("used_up", again_at=ends) if error.used_up else Found("unavailable")
    try:
        full = youtube.read([(d.kind, d.youtube_id) for d in found])
    except Failed as error:
        log.warning("YouTube gave no lengths: %s", error.reason)
        full = {}
    limits.worked(session)
    _store(session, wanted.key, [full.get((d.kind, d.youtube_id), d) for d in found], now)
    session.commit()
    tidy(session)
    session.commit()
    return _kept(session, person, wanted, SEARCH_KEPT) or Found("ok", read_at=now)


def _values(details: Details, now: datetime) -> dict[str, Any]:
    return {**{name: getattr(details, name) for name in DETAILS}, "read_at": now}


def _store(session: Session, key: bytes, found: list[Details], now: datetime) -> None:
    ids: dict[tuple[str, str], uuid.UUID] = {}
    if found:
        query = insert(Video).values(
            [
                {
                    "id": uuid.uuid4(),
                    "kind": d.kind,
                    "youtube_id": d.youtube_id,
                    **_values(d, now),
                }
                # Always in the same order, so that two searches never wait for each other.
                for d in sorted(found, key=lambda d: (d.kind, d.youtube_id))
            ]
        )
        query = query.on_conflict_do_update(
            index_elements=[Video.kind, Video.youtube_id],
            set_={name: query.excluded[name] for name in CLEARED},
        )
        rows = session.execute(query.returning(Video.kind, Video.youtube_id, Video.id))
        ids = {(kind, youtube_id): id_ for kind, youtube_id, id_ in rows}
    values = {"video_ids": [str(ids[d.kind, d.youtube_id]) for d in found], "read_at": now}
    kept = insert(VideoSearch).values(key_hash=key, **values)
    session.execute(kept.on_conflict_do_update(index_elements=["key_hash"], set_=values))


# --- 30 days --------------------------------------------------------------------------------------


def _unused() -> ColumnElement[bool]:
    marked = select(VideoMark.video_id).where(VideoMark.video_id == Video.id)
    attached = select(SessionVideo.video_id).where(SessionVideo.video_id == Video.id)
    return ~or_(marked.exists(), attached.exists())


def tidy(session: Session) -> None:
    """Forget what is too old: every search, every detail, and videos that nobody keeps."""
    oldest = clock.now() - LONGEST_KEPT
    session.execute(delete(VideoSearch).where(VideoSearch.read_at < oldest))
    while True:
        # Locked first. The next statement then sees every mark, and no new one can be made.
        ids = session.scalars(
            select(Video.id)
            .where(or_(Video.read_at < oldest, Video.read_at.is_(None) & _unused()))
            .limit(1000)
            .with_for_update(skip_locked=True)
        ).all()
        if not ids:
            return
        session.execute(delete(Video).where(Video.id.in_(ids), _unused()))
        session.execute(update(Video).where(Video.id.in_(ids)).values(CLEARED))
        session.commit()


def tidy_quietly(factory: sessionmaker[Session]) -> None:
    """For work that must go on, whatever happens here."""
    try:
        with factory() as session:
            tidy(session)
            session.commit()
    except SQLAlchemyError as error:
        log.error("Old videos could not be tidied: %s", type(error).__name__)


def need_reading(shown: list[Shown], youtube: YouTube | None) -> list[uuid.UUID]:
    """Those whose details are old, or were cleared and may be there again."""
    old = clock.now() - READ_AGAIN
    return [
        s.video.id
        for s in shown
        if (s.video.read_at < old if s.video.read_at else youtube is not None)
    ]


def read_again(engine: Engine, youtube: YouTube | None, ids: list[uuid.UUID]) -> None:
    """Ask YouTube about these again. A page that needs them works without it too."""
    try:
        if youtube and youtube.places.acquire(blocking=False):
            try:
                with _alone(engine, _REFRESHING, wait=False) as alone:
                    if alone:
                        _read_again(alone, youtube, ids)
            finally:
                youtube.places.release()
    except SQLAlchemyError as error:
        log.error("Old videos could not be read again: %s", type(error).__name__)
    tidy_quietly(sessionmaker(engine))


def _read_again(session: Session, youtube: YouTube, ids: list[uuid.UUID]) -> None:
    now = clock.now()
    if limits.paused(session, now):
        return
    query = select(Video.id, Video.kind, Video.youtube_id, Video.read_at).where(Video.id.in_(ids))
    rows = session.execute(query.order_by(Video.kind, Video.youtube_id)).all()
    old = [r for r in rows if r.read_at and r.read_at < now - READ_AGAIN]
    gone = [r for r in rows if r.read_at is None]
    # Most of these no longer exist, so each set is tried once a day only.
    names = ",".join(r.youtube_id for r in gone)
    if gone and limits.first_today(session, limits.day_ends(now), "video_gone", names):
        old += gone
    session.commit()
    if not old:
        return
    try:
        found = youtube.read([(r.kind, r.youtube_id) for r in old])
    except Failed as error:
        log.warning("YouTube did not give details again: %s", error.reason)
        limits.failed(session, clock.now())
        session.commit()
        return
    limits.worked(session)
    for row in sorted(old, key=lambda r: (r.kind, r.youtube_id)):
        details = found.get((row.kind, row.youtube_id))
        values = _values(details, now) if details else CLEARED
        session.execute(update(Video).where(Video.id == row.id).values(values))
    session.commit()


# --- Ideas ----------------------------------------------------------------------------------------


def ideas(session: Session, user_id: uuid.UUID) -> list[tuple[str, str, str]]:
    """Words, level and reason, from what this person wants to learn. Nothing is sent anywhere."""
    mine = select(Membership.id).where(Membership.user_id == user_id, Membership.status == "active")
    learning = session.scalars(
        select(MemberSkill)
        .where(MemberSkill.membership_id.in_(mine), MemberSkill.direction == "learn")
        .options(joinedload(MemberSkill.skill))
        .order_by(MemberSkill.created_at, MemberSkill.id)
    ).all()
    goals = session.scalars(
        select(Goal)
        .where(Goal.membership_id.in_(mine), Goal.status == "active")
        .options(joinedload(Goal.skill))
        .order_by(Goal.created_at, Goal.id)
    ).all()
    levels = {row.skill.name.casefold(): LEVEL_WORDS[row.level] for row in reversed(learning)}
    # A goal says more than a skill, so it comes first. Each skill is there once.
    reasons = [(goal.skill.name, f"Your goal: {goal.text}") for goal in goals]
    reasons += [(row.skill.name, f"You want to learn {row.skill.name}") for row in learning]
    made: dict[str, tuple[str, str, str]] = {}
    for name, because in reasons:
        level = levels.get(name.casefold(), "beginner")
        words = f"{name} for beginners" if level == "beginner" else f"{level.capitalize()} {name}"
        made.setdefault(name.casefold(), (words if len(words) <= 80 else name, level, because))
    return list(made.values())[:IDEAS]


# --- What a person keeps --------------------------------------------------------------------------


def mine(session: Session, user_id: uuid.UUID) -> list[Shown]:
    """Saved or finished, the latest first."""
    latest = func.greatest(VideoMark.saved_at, VideoMark.finished_at)
    query = select(VideoMark.video_id).where(VideoMark.user_id == user_id)
    ids = session.scalars(query.order_by(latest.desc(), VideoMark.video_id)).all()
    return _show(session, user_id, list(ids))


def _hold(session: Session, ids: set[uuid.UUID]) -> set[uuid.UUID]:
    """Those that exist. They cannot be tidied away before this transaction ends."""
    query = select(Video.id).where(Video.id.in_(ids)).order_by(Video.id)
    return set(session.scalars(query.with_for_update(read=True, key_share=True)))


def mark(
    session: Session, user_id: uuid.UUID, id_: uuid.UUID, *, saved: bool, finished: bool
) -> Shown:
    """Keep what the person says. It is never checked, and gives no XP."""
    accounts.lock_users(session, {user_id})
    if not _hold(session, {id_}):
        raise not_found()
    row = session.get(VideoMark, (user_id, id_))
    if saved or finished:
        if row is None:
            row = VideoMark(user_id=user_id, video_id=id_)
            session.add(row)
        now = clock.now()
        row.saved_at = (row.saved_at or now) if saved else None
        row.finished_at = (row.finished_at or now) if finished else None
    elif row:
        session.delete(row)
    session.flush()
    return _show(session, user_id, [id_])[0]


def session_videos(session: Session, me: Membership, session_id: uuid.UUID) -> list[Shown]:
    sessions.get_session(session, me, session_id)
    query = select(SessionVideo.video_id).where(SessionVideo.session_id == session_id)
    ids = session.scalars(query.order_by(SessionVideo.position)).all()
    return _show(session, me.user_id, list(ids))


def set_session_videos(
    session: Session, me: Membership, session_id: uuid.UUID, ids: list[uuid.UUID]
) -> list[Shown]:
    """Replace the list. Anyone in the session may, until it is cancelled."""
    row = sessions.get_session(session, me, session_id, lock=True)
    if row.status == "cancelled":
        raise Problem(409, "already_cancelled", "This session is cancelled")
    wanted = list(dict.fromkeys(ids))
    if set(wanted) - _hold(session, set(wanted)):
        raise Problem(422, "unknown_resource", "One of these videos is not known. Search again.")
    session.execute(delete(SessionVideo).where(SessionVideo.session_id == session_id))
    session.add_all(
        SessionVideo(session_id=session_id, video_id=id_, position=position)
        for position, id_ in enumerate(wanted)
    )
    session.flush()
    return session_videos(session, me, session_id)
