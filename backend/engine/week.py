"""Weekly free time, as minutes from Monday 00:00 UTC."""

from collections.abc import Iterable
from datetime import UTC, date, datetime, time, timedelta
from zoneinfo import ZoneInfo

WEEK_MINUTES = 7 * 24 * 60
SHORTEST = 30

# Sorted, separate windows that never cross the end of the week.
Week = tuple[tuple[int, int], ...]


def make_week(slots: Iterable[tuple[int, int, int, str]], monday: date) -> Week:
    """Convert (weekday, start minute, end minute, time zone) for the week of `monday`.

    The clock may change during the week, so each end of a slot is converted separately.
    """
    zero = datetime.combine(monday, time(), UTC)
    pieces = []
    for weekday, start, end, zone in slots:
        day = datetime.combine(monday + timedelta(days=weekday), time())
        first, last = (
            int(
                ((day + timedelta(minutes=m)).replace(tzinfo=ZoneInfo(zone)) - zero).total_seconds()
            )
            // 60
            for m in (start, end)
        )
        if last <= first:
            continue  # The slot falls inside an hour that the clock skips.
        first, last = first % WEEK_MINUTES, first % WEEK_MINUTES + last - first
        pieces.append((first, min(last, WEEK_MINUTES)))
        if last > WEEK_MINUTES:
            pieces.append((0, last - WEEK_MINUTES))
    merged: list[tuple[int, int]] = []
    for first, last in sorted(pieces):
        if merged and first <= merged[-1][1]:
            merged[-1] = (merged[-1][0], max(last, merged[-1][1]))
        else:
            merged.append((first, last))
    return tuple(merged)


def shared_windows(a: Week, b: Week) -> tuple[tuple[int, int], ...]:
    """Times when both are free for at least 30 minutes.

    A window over the end of the week is given once, with an end above WEEK_MINUTES.
    """
    found: list[tuple[int, int]] = []
    i = j = 0
    while i < len(a) and j < len(b):
        start, end = max(a[i][0], b[j][0]), min(a[i][1], b[j][1])
        if start < end:
            found.append((start, end))
        if a[i][1] <= b[j][1]:
            i += 1
        else:
            j += 1
    if len(found) > 1 and found[0][0] == 0 and found[-1][1] == WEEK_MINUTES:
        found[-1] = (found[-1][0], WEEK_MINUTES + found.pop(0)[1])
    return tuple(window for window in found if window[1] - window[0] >= SHORTEST)


def dated_windows(
    slots: Iterable[tuple[int, int, int, str]], start: datetime, end: datetime
) -> list[tuple[datetime, datetime]]:
    """The actual times, between two moments, when someone is usually free.

    Each date is converted by itself, so this is right on both sides of a clock change.
    """
    found = []
    # Two extra days on each side cover every time zone.
    first_day = (start - timedelta(days=2)).date()
    last_day = (end + timedelta(days=2)).date()
    for weekday, first, last, zone in slots:
        place = ZoneInfo(zone)
        day = first_day + timedelta(days=(weekday - first_day.weekday()) % 7)
        while day <= last_day:
            midnight = datetime.combine(day, time())
            a, b = (
                (midnight + timedelta(minutes=m)).replace(tzinfo=place).astimezone(UTC)
                for m in (first, last)
            )
            if max(a, start) < min(b, end):
                found.append((max(a, start), min(b, end)))
            day += timedelta(days=7)
    return sorted(found)
