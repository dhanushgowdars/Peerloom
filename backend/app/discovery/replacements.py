"""Other ways to learn a skill after a session has been cancelled."""

import uuid
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import datetime, timedelta

from sqlalchemy.orm import Session

from app import clock
from app.accounts.models import Membership
from app.discovery.service import Snapshot, take_snapshot
from app.sessions import service as sessions
from app.sessions.service import Lost
from engine.suggest import Suggestion, suggest
from engine.week import dated_windows

LOOK_AHEAD = timedelta(days=14)
Times = list[tuple[datetime, datetime]]


@dataclass(frozen=True)
class Replacement:
    person_id: uuid.UUID
    starts_at: datetime
    ends_at: datetime
    time_changes: bool
    suggestion: Suggestion | None = None  # For a person
    session_id: uuid.UUID | None = None  # For an open session


def _both(a: Times, b: Times) -> Times:
    found = [(max(x[0], y[0]), min(x[1], y[1])) for x in a for y in b]
    return sorted((start, end) for start, end in found if start < end)


def _without(times: Times, busy: Iterable[tuple[datetime, datetime]]) -> Times:
    for first, last in busy:
        pieces = [((s, min(e, first)), (max(s, last), e)) for s, e in times]
        times = [(s, e) for pair in pieces for s, e in pair if s < e]
    return sorted(set(times))


def _merged(times: Times) -> Times:
    found: Times = []
    for start, end in sorted(times):
        if found and start <= found[-1][1]:
            found[-1] = (found[-1][0], max(end, found[-1][1]))
        else:
            found.append((start, end))
    return found


def _closest(times: Times, wanted: datetime, length: timedelta) -> datetime | None:
    starts = [
        min(max(wanted, start), end - length) for start, end in times if end - start >= length
    ]
    return min(starts, key=lambda start: (abs(start - wanted), start), default=None)


def _next_quarter(moment: datetime) -> datetime:
    whole = moment.replace(second=0, microsecond=0)
    return whole + timedelta(minutes=15 - whole.minute % 15)


def find_replacements(
    session: Session, me: Membership, session_id: uuid.UUID, limit: int
) -> tuple[Snapshot, Lost, list[Replacement]]:
    """What one learner could do instead, with the original time first.

    Everything listed could be booked now: the person is free, has room that week and is open
    to requests, or the session has a seat. People keep the order of the usual suggestions.
    """
    lost = sessions.get_lost(session, me, session_id)
    snapshot = take_snapshot(session, me, hide_full=False)
    space, myself = snapshot.space, snapshot.space.members.get(me.id)
    original, length = lost.starts_at, lost.ends_at - lost.starts_at
    start = _next_quarter(clock.now())
    end = max(original, start) + LOOK_AHEAD
    if myself is None:
        return snapshot, lost, []
    busy = sessions.busy_times(session, me.space_id, start, end)

    # They had agreed to the original time, so it counts as free even outside their usual hours.
    kept: Times = [(original, lost.ends_at)] if original >= start else []
    usual = dated_windows(snapshot.slots[me.id], start, end)
    my_times = _without(_merged(usual + kept), busy.get(me.id, []))

    weeks: list[tuple[datetime, datetime, dict[uuid.UUID, int]]] = []
    day = start
    while day < end:
        first, last = clock.week_of(day, me.space.time_zone)
        weeks.append((first, last, sessions.teaching_counts(session, me.space_id, first, last)))
        day = last

    found: list[tuple[tuple[bool, int, int], Replacement]] = []
    for place, item in enumerate(suggest(space, myself, lost.skill_id).people):
        # The teacher ended this session, so they are not offered again for it.
        if not item.direct or item.member_id == lost.teacher_id:
            continue
        their_limit = space.members[item.member_id].weekly_limit
        room = [(a, b) for a, b, count in weeks if count.get(item.member_id, 0) < their_limit]
        times = _merged(dated_windows(snapshot.slots[item.member_id], start, end))
        times = _without(_both(times, my_times), busy.get(item.member_id, []))
        # A session belongs to the week in which it starts.
        options = [_closest(_both(times, [week]), original, length) for week in room]
        begins = [s for s in options if s is not None]
        if begins:
            best = min(begins, key=lambda s: (abs(s - original), s))
            row = Replacement(item.member_id, best, best + length, best != original, item)
            found.append(((row.time_changes, 1, place), row))

    mine = myself.level(lost.skill_id)
    seats = sessions.list_open(session, me, lost.skill_id)
    seats.sort(key=lambda s: (abs(s.starts_at - original), s.starts_at, s.id))
    for place, other in enumerate(seats):
        teacher = space.members.get(other.teacher_id)
        if teacher is None or teacher.teaches.get(lost.skill_id, 0) <= mine:
            continue
        if any(a < other.ends_at and other.starts_at < b for a, b in busy.get(me.id, [])):
            continue
        times_differ = (other.starts_at, other.ends_at) != (original, lost.ends_at)
        row = Replacement(
            teacher.id, other.starts_at, other.ends_at, times_differ, session_id=other.id
        )
        found.append(((times_differ, 0, place), row))
    found.sort(key=lambda pair: pair[0])
    return snapshot, lost, [row for _, row in found[:limit]]
