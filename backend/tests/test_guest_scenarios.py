"""Criterion C27: every scenario shows its named partner, in every week of a year."""

import uuid
from collections.abc import Callable
from dataclasses import replace
from datetime import UTC, date, datetime, time, timedelta
from typing import Any
from zoneinfo import ZoneInfo

import pytest
from fastapi import FastAPI
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.discovery.service import take_snapshot
from app.guests.scenarios import SITUATIONS, make_profile, place_of
from app.guests.schemas import GuestProfile
from app.models import (
    DiscoveryProfile,
    DiscoverySkill,
    LearnerProfile,
    Membership,
    MemberSkill,
    SessionRequest,
    Space,
    User,
)
from engine import model
from engine.suggest import suggest
from engine.week import make_week, shared_windows
from seeds import guests as copies
from seeds.sample import everyone
from seeds.skills import SKILLS, skill_id
from tests.conftest import Clock, Person, skill
from tests.guests import CODES, ZONE, enter

WEEKS = [date(2027, 1, 4) + timedelta(weeks=n) for n in range(52)]
ZONES = (ZONE, "America/Toronto", "Europe/London", "Pacific/Auckland")
BOTH = [(code, variant) for code in CODES for variant in (0, 1)]
Slots = list[tuple[int, int, int, str]]


@pytest.fixture(autouse=True)
def fixed_clock(clock: Clock) -> None:
    pass


# --- The profiles -----------------------------------------------------------------------


def test_the_guest_page_shows_six_different_people() -> None:
    # frontend/src/screens/guest/index.tsx begins with variants 0, 2, 4, 6, 8 and 10
    shown = [make_profile(code, 2 * n, ZONE) for n, code in enumerate(CODES)]
    assert len({p.portrait for p in shown}) == 6
    assert len({p.name for p in shown}) == 6


@pytest.mark.parametrize("code", CODES)
def test_profiles_can_be_repeated_and_differ(code: Any) -> None:
    made = [make_profile(code, n, ZONE) for n in range(12)]
    assert made == [make_profile(code, n, ZONE) for n in range(12)]
    assert len({p.name for p in made}) >= 6
    assert len({p.portrait for p in made}) >= 6
    # A number must not decide who wears religious dress
    assert not {p.portrait for p in made} & {"peeps-06", "peeps-10"}
    for number, one in enumerate(made):
        other = made[(number + 2) % 12]
        assert (one.skills, one.week) == (other.skills, other.week)
        assert one.skills != made[(number + 1) % 12].skills
        assert one.name != other.name
        assert GuestProfile.model_validate(one.model_dump()) == one


def test_everyone_named_exists_and_no_name_is_used_twice() -> None:
    club = [person["name"] for person in everyone()]
    abroad = [person.name for person in copies.STRANGERS]
    guests = [n for pair in SITUATIONS.values() for s in pair for n in s.names]
    names = [*club, *abroad, *guests]
    assert len(names) == len(set(names))
    assert copies.partners() <= {*club, *abroad}
    listed = {name for group in SKILLS.values() for name in group}
    for stranger in copies.STRANGERS:
        assert {name for name, *_ in (*stranger.teaches, *stranger.learns)} <= listed


def test_old_and_unusual_time_zones() -> None:
    assert place_of("Asia/Calcutta") == ("IN", "Bengaluru")
    assert place_of("America/New_York") == ("US", "New York")
    assert place_of("UTC") == (None, None)
    assert make_profile("international", 0, ZONE).time_zone == "America/Toronto"


# --- The partner ------------------------------------------------------------------------


def rezoned(slots: Slots, zone: str) -> Slots:
    return [(day, a, b, zone if at == ZONE else at) for day, a, b, at in slots]


def assert_first(space: model.Space, me: uuid.UUID, partner: str) -> None:
    people = suggest(space, space.members[me]).people
    assert str(people[0].member_id) == partner
    # A tie would be settled by identifiers, which are new for every guest.
    assert people[0].direct
    assert len(people) == 1 or not people[1].direct or people[0].score > people[1].score


def me_of(db: Session, person: Person) -> Membership:
    query = select(Membership).join(User).where(User.id == uuid.UUID(person.ids["user"]))
    me = db.scalars(query).one()
    me.space = db.get_one(Space, me.space_id)
    return me


@pytest.mark.parametrize(("code", "variant"), [b for b in BOTH if b[0] in CODES[:3]])
def test_the_best_helper_is_the_named_one(
    visitor: Callable[[], Person], db: Session, code: str, variant: int
) -> None:
    guest = enter(visitor, code, variant)
    shown = guest.get(f"{guest.ids['space']}/suggestions").json()["items"]
    assert shown[0]["person"]["id"] == guest.ids["partner"]
    assert "shared_time" in {reason["code"] for reason in shown[0]["reasons"]}
    if code == "exchange":
        assert "can_swap" in {reason["code"] for reason in shown[0]["reasons"]}

    me = me_of(db, guest)
    snapshot = take_snapshot(db, me)
    links = [(a, b) for a, others in snapshot.space.related.items() for b in others]
    for zone in ZONES:
        for monday in WEEKS:
            members = [
                replace(m, week=make_week(rezoned(snapshot.slots[m.id], zone), monday))
                for m in snapshot.space.members.values()
            ]
            assert_first(model.Space(members, links), me.id, guest.ids["partner"])


@pytest.mark.parametrize("variant", [0, 1])
def test_the_best_fellow_beginner_is_the_named_one(
    visitor: Callable[[], Person], db: Session, variant: int
) -> None:
    """The order of section 8, worked out here from the stored rows."""
    guest = enter(visitor, "two_beginners", variant)
    me = me_of(db, guest)
    slots = take_snapshot(db, me).slots
    speaks = {
        member: {spoken["code"] for spoken in languages}
        for member, languages in db.execute(
            select(Membership.id, LearnerProfile.languages).join(
                LearnerProfile, LearnerProfile.user_id == Membership.user_id
            )
        )
    }
    learning = list(db.scalars(select(MemberSkill).where(MemberSkill.study_together)))
    [mine] = [row for row in learning if row.membership_id == me.id]
    others = [
        row
        for row in learning
        if row.skill_id == mine.skill_id
        and row.membership_id != me.id
        and abs(row.level - mine.level) <= 1
    ]
    assert str(guest.ids["partner"]) in {str(row.membership_id) for row in others}
    for zone in ZONES:
        for monday in WEEKS:
            week = make_week(rezoned(slots[me.id], zone), monday)

            def order(row: MemberSkill, monday: date = monday, zone: str = zone, week: Any = week):  # type: ignore[no-untyped-def]
                theirs = make_week(rezoned(slots[row.membership_id], zone), monday)
                return (
                    not speaks[row.membership_id] & speaks[me.id],
                    row.level != mine.level,
                    not shared_windows(week, theirs),
                )

            ranked = sorted(others, key=order)
            assert str(ranked[0].membership_id) == guest.ids["partner"]
            assert not any(order(ranked[0]))
            assert len(ranked) == 1 or order(ranked[0]) < order(ranked[1])


@pytest.mark.parametrize("variant", [0, 1])
def test_fellow_beginners_through_the_api(
    visitor: Callable[[], Person], app: FastAPI, variant: int
) -> None:
    guest = enter(visitor, "two_beginners", variant)
    for relationship in ("together", "any"):
        path = f"{guest.ids['space']}/suggestions?relationship={relationship}"
        shown = guest.get(path).json()["items"]
        together = [item for item in shown if item["relationship"] == "together"]
        assert together[0]["person"]["id"] == guest.ids["partner"]


@pytest.mark.parametrize("variant", [0, 1])
def test_the_person_to_help_has_asked(
    visitor: Callable[[], Person], db: Session, variant: int
) -> None:
    guest = enter(visitor, "helper", variant)
    me = me_of(db, guest)
    snapshot = take_snapshot(db, me)
    partner = snapshot.space.members[uuid.UUID(guest.ids["partner"])]
    [asked] = db.scalars(select(SessionRequest).where(SessionRequest.status == "pending"))
    assert (asked.sender_id, asked.recipient_id) == (partner.id, me.id)
    assert partner.wants(asked.skill_id)
    assert model.can_teach(snapshot.space.members[me.id], partner, asked.skill_id)
    nobody_else = [
        m.id for m in snapshot.space.teachers[skill_id("Testing" if variant else "Java")]
    ]
    assert me.id in nobody_else
    for zone in ZONES:
        for monday in WEEKS:
            one, two = (
                make_week(rezoned(snapshot.slots[id_], zone), monday) for id_ in (me.id, partner.id)
            )
            assert shared_windows(one, two)
    # The time that they asked for is one when both are free.
    waiting = guest.get(f"{guest.ids['space']}/requests?box=received").json()["items"][0]
    local = datetime.fromisoformat(waiting["starts_at"]).astimezone(ZoneInfo(ZONE))
    assert (local.weekday(), local.hour) == ((5, 18) if variant else (5, 16))
    assert guest.post(f"{guest.ids['space']}/requests/{asked.id}/accept").status_code == 201


def published(db: Session) -> dict[uuid.UUID, tuple[DiscoveryProfile, str, model.Member]]:
    """Everyone in discovery as the engine would see them, with rough times for a week."""
    found = {}
    query = select(DiscoveryProfile, User.time_zone).join(User, User.id == DiscoveryProfile.user_id)
    for row, zone in db.execute(query):
        skills = list(
            db.scalars(select(DiscoverySkill).where(DiscoverySkill.user_id == row.user_id))
        )
        found[row.public_id] = (
            row,
            zone,
            model.Member(
                id=row.public_id,
                teaches={s.skill_id: s.level for s in skills if s.direction == "teach"},
                learns={
                    s.skill_id: (s.level, s.target_level)
                    for s in skills
                    if s.direction == "learn" and s.target_level
                },
            ),
        )
    return found


@pytest.mark.parametrize("variant", [0, 1])
def test_the_best_person_abroad_is_the_named_one(
    visitor: Callable[[], Person], db: Session, variant: int
) -> None:
    guest = enter(visitor, "international", variant)
    people = published(db)
    [me] = [id_ for id_, (row, *_) in people.items() if str(row.user_id) == guest.ids["user"]]
    hours = {part: (first * 60, last * 60) for part, first, last in copies.PARTS}
    assert len(people) == 11
    for monday in WEEKS:
        members = []
        for row, zone, member in people.values():
            slots = [
                (int(day), *hours[part], zone)
                for day, part in (code.split("_") for code in row.usual_times)
            ]
            members.append(replace(member, week=make_week(slots, monday)))
        assert_first(model.Space(members), me, guest.ids["partner"])


@pytest.mark.parametrize("variant", [0, 1])
def test_the_person_abroad_through_the_api(visitor: Callable[[], Person], variant: int) -> None:
    guest = enter(visitor, "international", variant)
    shown = guest.get("/discover?scope=worldwide").json()["items"]
    assert shown[0]["person"]["id"] == guest.ids["partner"]
    detail = guest.get(f"/discover/{guest.ids['partner']}")
    assert detail.status_code == 200, detail.text


# --- The past, at any moment ------------------------------------------------------------

ODD_WEEKS = [
    {"week": []},
    {"week": [{"weekday": day, "start": "00:00", "end": "24:00"} for day in range(7)]},
    {"skills": [], "goals": []},
]


@pytest.mark.parametrize("zone", [*ZONES, "UTC", "America/St_Johns"])
def test_the_past_holds_together_at_every_hour(zone: str) -> None:
    """Without the database: nobody is in two places, and nothing is in the wrong tense."""
    everything = [
        {
            "skill": {"id": skill(name), "name": name},
            "direction": "learn",
            "level": 0,
            "target_level": 1,
            "study_together": True,
        }
        for names in SKILLS.values()
        for name in names
    ]
    changes = [{}, *ODD_WEEKS, {"skills": everything[:20]}, {"skills": everything[-20:]}]
    # A year in steps that reach every weekday and hour, and each hour of one week
    moments = [datetime(2027, 1, 4, tzinfo=UTC) + timedelta(hours=h) for h in range(168)]
    moments += [datetime(2027, 1, 4, 0, 3, tzinfo=UTC) + timedelta(hours=97 * n) for n in range(90)]
    for number, now in enumerate(moments):
        code, variant = BOTH[number % len(BOTH)]
        base = make_profile(code, variant, zone).model_dump(mode="json")  # type: ignore[arg-type]
        guest = GuestProfile.model_validate({**base, **changes[number % len(changes)]})
        copy = copies.Copy(uuid.uuid4(), guest, now)
        copy.make_club()
        copy.make_strangers()
        copy.make_guest(None)
        copy.make_past()
        copy.make_board()
        check_past(copy, now)


def check_past(copy: copies.Copy, now: datetime) -> None:
    rows = copy.rows
    booked: dict[Any, list[tuple[datetime, datetime]]] = {}
    for booking in rows["bookings"]:
        a, b = map(datetime.fromisoformat, booking["during"].strip("[)").split(","))
        assert all(b <= c or a >= d for c, d in booked.setdefault(booking["user_id"], []))
        booked[booking["user_id"]].append((a, b))
    for session in rows["sessions"]:
        if session["status"] == "completed":
            assert session["ends_at"] < session["updated_at"] <= now
    # Only the guest's own sessions have a plan.
    states = [r["status"] for r in rows["sessions"] if r["agenda"]]
    assert sorted(states) == ["completed", "completed", "confirmed", "confirmed"]
    [coming] = [r for r in rows["sessions"] if r["starts_at"] > now]
    assert coming["starts_at"] - now < timedelta(days=3)
    [waiting] = [r for r in rows["requests"] if r["status"] == "pending"]
    assert now < waiting["expires_at"] <= waiting["starts_at"] < now + timedelta(days=11)
    for request in rows["requests"]:
        assert request["created_at"] <= request["updated_at"] <= now
        assert request["expires_at"] <= request["starts_at"]
    for table in ("events", "xp_events", "notifications", "reflections", "learning_log"):
        assert all(row["created_at"] <= now for row in rows[table])
    assert all(event["space_id"] for event in rows["events"])

    local = now.astimezone(ZoneInfo(copy.zone))
    monday = datetime.combine(
        local.date() - timedelta(days=local.weekday()), time(), ZoneInfo(copy.zone)
    )
    joined = {m["user_id"] for m in rows["memberships"] if m["on_leaderboard"]}
    this_week = {
        x["user_id"] for x in rows["xp_events"] if x["partner_id"] and x["created_at"] >= monday
    }
    assert len(joined & this_week) >= 5
    assert copy.me.user_id not in joined
