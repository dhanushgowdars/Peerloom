"""The current time, in one place so that tests can set it."""

from datetime import UTC, date, datetime, time, timedelta
from zoneinfo import ZoneInfo


def now() -> datetime:
    return datetime.now(UTC)


def week_of(moment: datetime, time_zone: str) -> tuple[datetime, datetime]:
    """The start and end of the calendar week that contains a moment, Monday to Monday.

    This is local time, so a week in which the clock changes is an hour shorter or longer.
    """
    zone = ZoneInfo(time_zone)
    today: date = moment.astimezone(zone).date()
    monday = today - timedelta(days=today.weekday())
    first, last = (
        datetime.combine(day, time(), zone).astimezone(UTC)
        for day in (monday, monday + timedelta(days=7))
    )
    return first, last
