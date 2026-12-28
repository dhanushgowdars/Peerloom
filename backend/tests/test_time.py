"""Criterion 3.9: free time and bookings across clock changes.

New York and London change their clocks on different dates. Kolkata never does.
"""

from datetime import UTC, datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo

import pytest
from sqlalchemy.orm import Session

from app.clock import week_of
from tests.booking import HOUR, ask, book, cancel, free, limit, offers, ok, wants
from tests.conftest import Clock, NewPerson, World, code_of, crowd

# The Monday before each change in 2027, and the hours in the week that contains it
CHANGES = [
    ("America/New_York", datetime(2027, 3, 8, tzinfo=UTC), 167),
    ("America/New_York", datetime(2027, 11, 1, tzinfo=UTC), 169),
    ("Europe/London", datetime(2027, 3, 22, tzinfo=UTC), 167),
    ("Europe/London", datetime(2027, 10, 25, tzinfo=UTC), 169),
    ("Asia/Kolkata", datetime(2027, 3, 8, tzinfo=UTC), 168),
    ("Asia/Kolkata", datetime(2027, 10, 25, tzinfo=UTC), 168),
]


def local(moment: str, zone: str) -> str:
    return f"{datetime.fromisoformat(moment).astimezone(ZoneInfo(zone)):%a %H:%M}"


@pytest.mark.parametrize(("zone", "monday", "hours"), CHANGES)
def test_a_week_is_the_right_length(zone: str, monday: datetime, hours: int) -> None:
    first, last = week_of(monday + timedelta(days=3), zone)
    assert (last - first) == timedelta(hours=hours)
    for moment in (first, last):
        assert f"{moment.astimezone(ZoneInfo(zone)):%a %H:%M}" == "Mon 00:00"
    assert week_of(last - timedelta(seconds=1), zone) == (first, last)
    assert week_of(last, zone)[0] == last


@pytest.mark.parametrize(("zone", "monday", "hours"), CHANGES)
def test_free_time_keeps_its_local_hour(
    world: World,
    new_person: NewPerson,
    db: Session,
    clock: Clock,
    zone: str,
    monday: datetime,
    hours: int,
) -> None:
    """A weekly hour stays at 18:00 on both sides of the change, though its UTC time moves."""
    [ana] = crowd(world, new_person, "Ana")
    space, me, teacher = world.space, world.member, world.organiser
    ok(teacher.patch(space, {"time_zone": zone}))
    ok(me.patch("/me", {"time_zone": zone}))
    wants(me, space, "SQL", 0, 3)
    offers(teacher, space, "SQL")
    offers(ana, space, "SQL")
    limit(teacher, space, 5)
    limit(ana, space, 1)
    # Wednesday before the change, and Wednesday after it
    for person in (me, ana):
        free(person, space, (2, "18:00", "19:00"), zone=zone)
    clock.time = monday
    places = ZoneInfo(zone)
    before = datetime(monday.year, monday.month, monday.day, 18, tzinfo=places) + timedelta(days=2)
    after = before + timedelta(days=7)  # Local arithmetic, so it is 18:00 again
    gap = after.astimezone(UTC) - before.astimezone(UTC)
    assert gap == timedelta(hours=hours)

    # Suggestions name the local hour.
    [first] = [i for i in suggestions(me, space) if i["person"]["display_name"] == "Ana"]
    times = next(r["times"] for r in first["reasons"] if r["code"] == "shared_time")
    assert [(t["weekday"], t["start"], t["end"]) for t in times] == [(2, "18:00", "19:00")]

    found = []
    for at in (before, after):
        lost = book(me, teacher, space, at)
        assert local(lost["starts_at"], zone) == "Wed 18:00"
        cancel(db, teacher, space, lost["id"])
        items = ok(me.get(f"{space}/sessions/{lost['id']}/replacements"))["items"]
        [item] = [i for i in items if i["person"]["display_name"] == "Ana"]
        assert not item["time_changes"]
        found.append(datetime.fromisoformat(item["starts_at"]))
        assert ok(book_as_shown(me, ana, space, item))["status"] == "confirmed"
    assert found[1] - found[0] == gap  # A limit of one a week allows both.


def suggestions(person: Any, space: str) -> Any:
    return ok(person.get(f"{space}/suggestions"))["items"]


def book_as_shown(me: Any, teacher: Any, space: str, item: Any) -> Any:
    asked = ok(ask(me, teacher, space, datetime.fromisoformat(item["starts_at"])))
    return teacher.post(f"{space}/requests/{asked['id']}/accept")


@pytest.mark.parametrize(
    ("zone", "day"),
    [("America/New_York", datetime(2027, 11, 7)), ("Europe/London", datetime(2027, 10, 31))],
)
def test_the_repeated_hour_is_two_different_hours(
    world: World, clock: Clock, zone: str, day: datetime
) -> None:
    """01:15 comes twice that night. Sessions at both do not overlap, because an offset is sent."""
    space, me, teacher = world.space, world.member, world.organiser
    offers(teacher, space, "SQL")
    clock.time = day.replace(tzinfo=UTC) - timedelta(days=3)
    first = day.replace(hour=1, minute=15, tzinfo=ZoneInfo(zone))
    second = first.replace(fold=1)
    assert second.astimezone(UTC) - first.astimezone(UTC) == HOUR
    one = book(me, teacher, space, first)
    two = book(me, teacher, space, second)
    assert local(one["starts_at"], zone) == local(two["starts_at"], zone) == "Sun 01:15"
    again = ask(me, teacher, space, second.astimezone(UTC) + timedelta(minutes=30))
    assert code_of(again) == (409, "already_booked")


@pytest.mark.parametrize(
    ("zone", "day"),
    [("America/New_York", datetime(2027, 3, 14)), ("Europe/London", datetime(2027, 3, 28))],
)
def test_a_session_over_the_missing_hour_has_its_full_length(
    world: World, clock: Clock, zone: str, day: datetime
) -> None:
    space, me, teacher = world.space, world.member, world.organiser
    offers(teacher, space, "SQL")
    clock.time = day.replace(tzinfo=UTC) - timedelta(days=3)
    start = day.replace(hour=0, minute=30, tzinfo=ZoneInfo(zone)).astimezone(UTC)
    start += timedelta(hours=1 if zone == "America/New_York" else 0)  # Half an hour before
    made = book(me, teacher, space, start)
    length = datetime.fromisoformat(made["ends_at"]) - datetime.fromisoformat(made["starts_at"])
    assert length == HOUR
    wall = [local(made[k], zone)[-5:] for k in ("starts_at", "ends_at")]
    assert wall in (["01:30", "03:30"], ["00:30", "02:30"])


@pytest.mark.parametrize("zone", ["America/New_York", "Europe/London", "Asia/Kolkata"])
def test_a_weekly_limit_follows_the_spaces_week(world: World, clock: Clock, zone: str) -> None:
    """Sunday evening and Monday morning are different weeks, by the space's own clock."""
    space, me, teacher = world.space, world.member, world.organiser
    ok(teacher.patch(space, {"time_zone": zone}))
    offers(teacher, space, "SQL")
    limit(teacher, space, 1)
    # The clocks in London change on this Sunday, and those in New York two weeks earlier.
    clock.time = datetime(2027, 3, 25, tzinfo=UTC)
    sunday = datetime(2027, 3, 28, 23, 0, tzinfo=ZoneInfo(zone))
    book(me, teacher, space, sunday)
    assert code_of(ask(me, teacher, space, sunday - 3 * HOUR)) == (409, "week_full")
    book(me, teacher, space, sunday + HOUR)
    assert code_of(ask(me, teacher, space, sunday + 3 * HOUR)) == (409, "week_full")
