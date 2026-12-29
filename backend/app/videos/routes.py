"""Search YouTube through its official API, and keep, finish or share what it finds."""

import uuid
from collections.abc import Callable
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy.orm import Session

from app import clock, ratelimit
from app.accounts.models import Membership
from app.db import Db
from app.deps import AppSettings, CurrentUser, require
from app.errors import Problem
from app.permissions import Action
from app.retry import RetryingRoute
from app.videos import schemas as s
from app.videos import service

router = APIRouter(tags=["videos"], route_class=RetryingRoute)

Reader = Annotated[Membership, Depends(require(Action.READ_PRIVATE))]
Party = Annotated[Membership, Depends(require(Action.ANSWER))]
ATTACHED = "/spaces/{space_id}/sessions/{session_id}/videos"


def _video(shown: service.Shown) -> s.VideoOut:
    return s.VideoOut.model_validate(
        {
            "id": shown.video.id,
            "kind": shown.video.kind,
            "url": shown.url,
            **shown.details,
            "saved": shown.saved,
            "finished": shown.finished,
        }
    )


def _up_to_date(
    request: Request, db: Session, load: Callable[[Session], list[service.Shown]]
) -> s.VideosOut:
    """A list whose old details were read again first, if YouTube answers."""
    shown, youtube = load(db), request.app.state.youtube
    if old := service.need_reading(shown, youtube):
        db.commit()  # Gives the connection back before anyone waits for YouTube.
        service.read_again(request.app.state.engine, youtube, old)
        with request.app.state.session_factory() as later:
            shown = load(later)
    return s.VideosOut(items=[_video(v) for v in shown])


@router.get("/videos/search")
def search_videos(
    request: Request,
    user: CurrentUser,
    db: Db,
    settings: AppSettings,
    q: Annotated[s.Words, Query(description="2 to 80 characters")],
    level: s.VideoLevel | None = None,
    kind: s.VideoKind | None = None,
    language: Annotated[
        str | None,
        Query(pattern="^[a-z]{2}(-[A-Za-z]{2,4})?$", description="Preferred, not guaranteed"),
    ] = None,
) -> s.FoundVideosOut:
    """What YouTube finds, in its own order. Nobody reviewed it.

    Ask only when a person presses a button. The answer is 200 even when YouTube cannot be used:
    `state` says why, and `search_url` always works.
    """
    if language and language not in {"zh-Hans", "zh-Hant"}:
        language = language[:2]  # YouTube knows no regions here.
    wanted = service.Wanted(q, level, kind, language)
    db.commit()  # Gives the connection back before anyone waits for YouTube.
    try:
        ratelimit.count_attempt(request, "video_search", str(user.id))
    except Problem:
        # At the latest. This counts every search, also those that YouTube never saw.
        again_at = clock.now() + ratelimit.LIMITS["video_search"][1]
        found = service.Found("wait", again_at=again_at)
    else:
        found = service.search(
            request.app.state.engine,
            request.app.state.youtube,
            user.id,
            wanted,
            guest=user.sandbox_id is not None or user.is_sample,
            daily=settings.youtube_daily_searches,
        )
    return s.FoundVideosOut(
        state=found.state,
        items=[_video(v) for v in found.items],
        read_at=found.read_at,
        again_at=found.again_at,
        search_url=wanted.url,
    )


@router.get("/videos/ideas")
def list_video_ideas(user: CurrentUser, db: Db) -> s.VideoIdeasOut:
    """What to search for, from my own skills and goals. YouTube is not asked."""
    return s.VideoIdeasOut(
        items=[
            s.VideoIdeaOut.model_validate({"words": words, "level": level, "because": because})
            for words, level, because in service.ideas(db, user.id)
        ]
    )


@router.get("/videos/mine")
def list_my_videos(request: Request, user: CurrentUser, db: Db) -> s.VideosOut:
    """Everything I saved or finished, the latest first."""
    return _up_to_date(request, db, lambda session: service.mine(session, user.id))


@router.put("/videos/{video_id}/mark")
def mark_video(video_id: uuid.UUID, body: s.VideoMarkIn, user: CurrentUser, db: Db) -> s.VideoOut:
    """Save it or say that I finished it. This gives no XP."""
    return _video(service.mark(db, user.id, video_id, saved=body.saved, finished=body.finished))


@router.get(ATTACHED)
def get_session_videos(session_id: uuid.UUID, me: Reader, request: Request, db: Db) -> s.VideosOut:
    return _up_to_date(request, db, lambda later: service.session_videos(later, me, session_id))


@router.put(ATTACHED)
def set_session_videos(
    session_id: uuid.UUID, body: s.SessionVideosIn, me: Party, db: Db
) -> s.VideosOut:
    shown = service.set_session_videos(db, me, session_id, body.video_ids)
    return s.VideosOut(items=[_video(v) for v in shown])
