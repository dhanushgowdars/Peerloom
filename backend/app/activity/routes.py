"""Learning log, XP, streaks, achievements, leaderboard and notifications."""

import uuid
from datetime import date
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Path

from app.accounts.models import Membership
from app.activity import rules, service
from app.activity import schemas as s
from app.db import Db
from app.deps import CurrentUser, require
from app.permissions import Action
from app.retry import RetryingRoute
from app.schemas import PersonRef, SkillRef

router = APIRouter(tags=["activity"], route_class=RetryingRoute)

Viewer = Annotated[Membership, Depends(require(Action.VIEW_SPACE))]
Me = Annotated[Membership, Depends(require(Action.EDIT_OWN_PROFILE))]


def _skill(skill: tuple[uuid.UUID, str] | None) -> SkillRef | None:
    return SkillRef(id=skill[0], name=skill[1]) if skill else None


def _person(person: service.Person) -> PersonRef:
    return PersonRef(id=person.id, display_name=person.display_name, portrait=person.portrait)


def _log(log: service.Log) -> s.LogEntryOut:
    return s.LogEntryOut(day=log.day, minutes=log.minutes, skill=_skill(log.skill), note=log.note)


@router.get("/me/progress")
def get_progress(user: CurrentUser, db: Db) -> s.ProgressOut:
    """Your own XP, streak and achievements. Nobody else can read them."""
    found = service.progress(db, user.id, user.time_zone)
    number, start, after = found.rank
    return s.ProgressOut(
        xp=found.xp,
        rank=s.RankOut(number=number, from_=start, next=after),
        xp_today=found.xp_today,
        daily_limit=rules.DAILY_LIMIT,
        today=found.today,
        streak=s.StreakOut.model_validate(found.streak, from_attributes=True),
        days=[s.DayOut.model_validate({"day": d, "xp": x, "kinds": k}) for d, x, k in found.days],
        recent=[
            s.RecentOut.model_validate(
                {"day": day, "kind": kind, "points": points, "skill": _skill(skill)}
            )
            for day, kind, points, skill in found.recent
        ],
        achievements=[
            s.AchievementOut.model_validate(a, from_attributes=True) for a in found.achievements
        ],
        log=_log(found.log) if found.log else None,
    )


@router.put("/me/learning-log/{date}")
def write_log(
    day: Annotated[date, Path(alias="date")], body: s.LogIn, user: CurrentUser, db: Db
) -> s.LogEntryOut:
    """What you worked on, today or yesterday by your own clock."""
    return _log(service.write_log(db, user.id, user.time_zone, day, **body.model_dump()))


def _board(board: service.Board) -> s.LeaderboardOut:
    return s.LeaderboardOut(
        joined=board.joined,
        week_start=board.week_start,
        shown=board.shown,
        needed=service.BOARD_NEEDS,
        top=[s.PlaceOut(place=p.place, person=_person(p.person), xp=p.xp) for p in board.top],
        me=s.MyPlaceOut(place=board.me.place, xp=board.me.xp) if board.me else None,
    )


@router.get("/spaces/{space_id}/leaderboard")
def get_leaderboard(me: Viewer, db: Db) -> s.LeaderboardOut:
    """This week, for those who joined. Shown once enough people take part."""
    return _board(service.leaderboard(db, me))


@router.put("/spaces/{space_id}/leaderboard/me")
def set_leaderboard(body: s.JoinIn, me: Me, db: Db) -> s.LeaderboardOut:
    return _board(service.join_leaderboard(db, me, body.joined))


def _notice(n: service.Notice) -> s.NoticeOut:
    values: dict[str, Any] = {
        "id": n.id,
        "kind": n.kind,
        "space_id": n.space_id,
        "subject_id": n.subject_id,
        "person": _person(n.person) if n.person else None,
        "skill": _skill(n.skill),
        "achievement": n.achievement,
        "read": n.read,
        "created_at": n.created_at,
    }
    return s.NoticeOut.model_validate(values)


@router.get("/me/notifications")
def list_notifications(user: CurrentUser, db: Db) -> s.NoticesOut:
    items, unread = service.list_notices(db, user.id)
    return s.NoticesOut(items=[_notice(n) for n in items], unread=unread)


@router.post("/me/notifications/read", status_code=204)
def read_notifications(body: s.ReadIn, user: CurrentUser, db: Db) -> None:
    service.mark_read(db, user.id, body.ids)
