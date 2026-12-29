"""How often YouTube may be asked. Counted in PostgreSQL, so every process shares the counts.

YouTube's day ends at midnight in California, so every count here does too. The table is the one
of app/ratelimit.py, but `window_start` holds the END of the day or pause: a day in autumn has 25
hours, and counts are tidied away 24 hours after that moment.
"""

import uuid
from datetime import UTC, datetime, time, timedelta
from typing import Literal
from zoneinfo import ZoneInfo

from sqlalchemy import case, delete, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.ratelimit import RateLimit, _key

PERSON = 10
GUEST = 3
GUESTS_TOGETHER = 10
FAILURES = 3  # In a row, before a pause
PAUSE = timedelta(minutes=1)
_CALIFORNIA = ZoneInfo("America/Los_Angeles")
_ALL_OF_THEM = 1_000_000


def day_ends(now: datetime) -> datetime:
    today = now.astimezone(_CALIFORNIA).date()
    return datetime.combine(today + timedelta(days=1), time(), _CALIFORNIA).astimezone(UTC)


def _add(session: Session, ends: datetime, *key: str) -> int:
    """Count one more until `ends`. Earlier days no longer count."""
    r = RateLimit
    query = (
        insert(r)
        .values(key_hash=_key(*key), window_start=ends, count=1)
        .on_conflict_do_update(
            index_elements=[r.key_hash],
            set_={
                "count": case((r.window_start == ends, r.count + 1), else_=1),
                "window_start": ends,
            },
        )
        .returning(r.count)
    )
    return session.scalars(query).one()


def take(
    session: Session, user_id: uuid.UUID, *, guest: bool, daily: int, ends: datetime
) -> Literal["used_up", "wait"] | None:
    """Take one search of today. If this refuses, the caller rolls back, so nothing is taken."""
    mine = _add(session, ends, "video_person", str(user_id))
    together = _add(session, ends, "video_guests") if guest else 0
    if _add(session, ends, "video_day") > daily:
        return "used_up"
    if mine > (GUEST if guest else PERSON) or together > GUESTS_TOGETHER:
        return "wait"
    return None


def use_up(session: Session, ends: datetime) -> None:
    """YouTube said that today's searches are used up. Do not ask again today."""
    values = {"window_start": ends, "count": _ALL_OF_THEM}
    query = insert(RateLimit).values(key_hash=_key("video_day"), **values)
    session.execute(query.on_conflict_do_update(index_elements=["key_hash"], set_=values))


def first_today(session: Session, ends: datetime, *key: str) -> bool:
    return _add(session, ends, *key) == 1


# --- A short pause after failures -----------------------------------------------------------


def failed(session: Session, now: datetime) -> None:
    r = RateLimit
    query = insert(r).values(key_hash=_key("video_failures"), window_start=now + PAUSE, count=1)
    session.execute(
        query.on_conflict_do_update(
            index_elements=[r.key_hash],
            set_={"window_start": now + PAUSE, "count": r.count + 1},
        )
    )


def worked(session: Session) -> None:
    session.execute(delete(RateLimit).where(RateLimit.key_hash == _key("video_failures")))


def paused(session: Session, now: datetime) -> bool:
    query = select(RateLimit.key_hash).where(
        RateLimit.key_hash == _key("video_failures"),
        RateLimit.count >= FAILURES,
        RateLimit.window_start > now,
    )
    return session.scalar(query) is not None
