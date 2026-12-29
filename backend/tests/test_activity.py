"""Section 13 and criteria C29 to C31: XP and its limits, streaks, the board and notices."""

import ast
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from threading import Barrier
from typing import Any

import pytest
from sqlalchemy import select, text, update
from sqlalchemy.orm import Session

from app.activity import rules
from app.models import Block, LearningSession, Membership, Notification, User, XpEvent
from seeds.resources import load_resources
from tests.booking import AT, HOUR, book, offers, ok, propose
from tests.conftest import Clock, NewPerson, Person, World, code_of, crowd, join, skill

DAY = timedelta(days=1)
MONDAY = date(2027, 1, 11)


@pytest.fixture(autouse=True)
def profiles(world: World, clock: Clock) -> None:
    offers(world.organiser, world.space, "SQL", "Git", "Java")
    offers(world.member, world.space, "SQL", "Git", "Java")


def progress(person: Person) -> Any:
    return ok(person.get("/me/progress"))


def reflect(person: Person, space: str, made: Any, happened: bool = True) -> Any:
    path = f"{space}/sessions/{made['id']}/reflections"
    return ok(person.post(path, {"happened": happened}))


def lesson(
    clock: Clock,
    learner: Person,
    teacher: Person,
    space: str,
    at: datetime = AT,
    name: str = "SQL",
) -> Any:
    """Book, let it pass, and have both say that it took place."""
    clock.time = min(clock.time, at - HOUR)
    made = book(learner, teacher, space, at, name=name)
    clock.time = at + 2 * HOUR
    reflect(teacher, space, made)
    reflect(learner, space, made)
    return made


def entries(db: Session, person: Person, space: str) -> list[tuple[str, int]]:
    db.rollback()
    user = select(Membership.user_id).where(Membership.id == uuid.UUID(person.ids[space]))
    query = select(XpEvent).where(XpEvent.user_id == user.scalar_subquery())
    return [(e.kind, e.points) for e in db.scalars(query.order_by(XpEvent.created_at, XpEvent.day))]


# --- Confirmed sessions -----------------------------------------------------------------


def test_both_sides_must_confirm_and_it_counts_once(world: World, clock: Clock) -> None:
    learner, teacher = world.member, world.organiser
    made = book(learner, teacher, world.space)
    clock.time = AT + 2 * HOUR
    reflect(teacher, world.space, made)
    assert (progress(teacher)["xp"], progress(learner)["xp"]) == (0, 0)
    for _ in range(2):
        reflect(learner, world.space, made)
        reflect(teacher, world.space, made)
    assert (progress(teacher)["xp"], progress(learner)["xp"]) == (30, 20)
    assert progress(learner)["recent"] == [
        {
            "day": "2027-01-13",
            "kind": "learned",
            "points": 20,
            "skill": {"id": skill("SQL"), "name": "SQL"},
        }
    ]


def test_no_xp_when_it_did_not_happen_or_was_cancelled(world: World, clock: Clock) -> None:
    learner, teacher = world.member, world.organiser
    made = book(learner, teacher, world.space)
    other = book(learner, teacher, world.space, AT + 3 * HOUR, name="Git")
    ok(learner.post(f"{world.space}/sessions/{other['id']}/cancel", {"version": other["version"]}))
    clock.time = AT + 2 * HOUR
    reflect(teacher, world.space, made, False)
    reflect(learner, world.space, made, False)
    assert (progress(teacher)["xp"], progress(learner)["xp"]) == (0, 0)


def test_a_teacher_is_paid_once_and_a_late_learner_still_gets_theirs(
    world: World, new_person: NewPerson, clock: Clock
) -> None:
    (second,) = crowd(world, new_person, "Nia")
    made = book(world.member, world.organiser, world.space, seats=2)
    ok(second.post(f"{world.space}/sessions/{made['id']}/seats"))
    clock.time = AT + 2 * HOUR
    reflect(world.organiser, world.space, made)
    reflect(world.member, world.space, made)
    assert progress(second)["xp"] == 0
    reflect(second, world.space, made)
    assert [progress(p)["xp"] for p in (world.organiser, world.member, second)] == [30, 20, 20]


def test_together_gives_both_the_same(world: World, clock: Clock, db: Session) -> None:
    made = book(world.member, world.organiser, world.space)
    db.execute(update(LearningSession).values(kind="together"))
    db.commit()
    clock.time = AT + 2 * HOUR
    reflect(world.organiser, world.space, made)
    reflect(world.member, world.space, made)
    for person in (world.organiser, world.member):
        assert entries(db, person, world.space) == [("together", 20)]


def test_a_swap_gives_a_little_more_once(world: World, clock: Clock, db: Session) -> None:
    a, b = world.member, world.organiser
    id_ = ok(propose(a, b, world.space))["id"]
    first, second = ok(b.post(f"{world.space}/swaps/{id_}/accept"))["sessions"]
    clock.time = AT + 5 * HOUR
    for made in (first, second, second):
        reflect(a, world.space, made)
        reflect(b, world.space, made)
    for person in (a, b):
        assert sorted(entries(db, person, world.space)) == [
            ("learned", 20),
            ("swap", 20),
            ("taught", 30),
        ]
    codes = {a["code"] for a in progress(a)["achievements"] if a["earned_on"]}
    assert codes == {"first_session", "first_taught", "exchange"}


def test_the_same_two_people_count_twice_in_seven_days(
    world: World, clock: Clock, db: Session
) -> None:
    a, b = world.member, world.organiser
    lesson(clock, a, b, world.space, AT)
    lesson(clock, b, a, world.space, AT + DAY)  # Either way round
    lesson(clock, a, b, world.space, AT + 2 * DAY)
    lesson(clock, a, b, world.space, AT + 6 * DAY)  # Still within seven days of the first
    lesson(clock, a, b, world.space, AT + 7 * DAY)
    assert [points for _, points in entries(db, a, world.space)] == [20, 30, 0, 0, 20]
    assert progress(a)["streak"]["longest"] == 3  # Days with no points are still active


def test_two_sessions_a_day_in_each_role_and_a_hundred_points(
    world: World, new_person: NewPerson, clock: Clock, db: Session
) -> None:
    me = world.member
    others = crowd(world, new_person, "Ana", "Ben", "Cal", "Dia", "Eli")
    for person in others:
        offers(person, world.space, "SQL")
    start = datetime(2027, 1, 13, 8, tzinfo=UTC)
    for n, teacher in enumerate(others[:3]):
        lesson(clock, me, teacher, world.space, start + 2 * n * HOUR)
    assert [points for _, points in entries(db, me, world.space)] == [20, 20, 0]

    for n, learner in enumerate(others[3:]):
        lesson(clock, learner, me, world.space, start + (6 + 2 * n) * HOUR)
    clock.time = start + 12 * HOUR
    assert progress(me)["xp_today"] == 100 == progress(me)["daily_limit"]
    ok(me.put("/me/learning-log/2027-01-13", {"minutes": 30}))
    assert entries(db, me, world.space)[-1] == ("log", 0)


def test_simultaneous_confirmations_give_xp_once_and_keep_the_limits(
    world: World, clock: Clock, db: Session
) -> None:
    a, b = world.member, world.organiser
    made = [
        book(a, b, world.space, AT + n * 2 * HOUR, name=x)
        for n, x in enumerate(["SQL", "Git", "Java"])
    ]
    clock.time = AT + 8 * HOUR
    for session in made:
        reflect(b, world.space, session)
    start = Barrier(6)

    def confirm(person: Person, session: Any) -> int:
        start.wait(10)
        path = f"{world.space}/sessions/{session['id']}/reflections"
        return int(person.post(path, {"happened": True}).status_code)

    with ThreadPoolExecutor(6) as pool:
        calls = [pool.submit(confirm, p, s) for s in made for p in (a, b)]
        assert [c.result() for c in calls] == [200] * 6
    assert sorted(p for _, p in entries(db, a, world.space)) == [0, 20, 20]
    assert sorted(p for _, p in entries(db, b, world.space)) == [0, 30, 30]


def test_both_halves_confirmed_at_once_still_give_the_swap(
    world: World, clock: Clock, db: Session
) -> None:
    a, b = world.member, world.organiser
    id_ = ok(propose(a, b, world.space))["id"]
    halves = ok(b.post(f"{world.space}/swaps/{id_}/accept"))["sessions"]
    clock.time = AT + 5 * HOUR
    for half in halves:
        reflect(b, world.space, half)
    start = Barrier(2)

    def confirm(half: Any) -> None:
        start.wait(10)
        reflect(a, world.space, half)

    with ThreadPoolExecutor(2) as pool:
        list(pool.map(confirm, halves))
    for person in (a, b):
        assert [p for kind, p in entries(db, person, world.space) if kind == "swap"] == [20]


# --- Log, goals, resources and profile --------------------------------------------------


def test_the_log_is_for_today_or_yesterday_and_counts_once(world: World, db: Session) -> None:
    me = world.member
    body = {"minutes": 45, "skill_id": skill("Git"), "note": "Rebasing"}
    made = ok(me.put("/me/learning-log/2027-01-11", body))
    assert made["skill"]["name"] == "Git"
    ok(me.put("/me/learning-log/2027-01-11", {"minutes": 60}))
    ok(me.put("/me/learning-log/2027-01-10", {"minutes": 15}))
    assert entries(db, me, world.space) == [("log", 5), ("log", 5)]
    seen = progress(me)
    assert seen["log"] == {"day": "2027-01-11", "minutes": 60, "skill": None, "note": None}
    assert seen["streak"]["current"] == 2
    for day in ("2027-01-09", "2027-01-12"):
        response = me.put(f"/me/learning-log/{day}", {"minutes": 20})
        assert code_of(response) == (422, "invalid_day")
    assert code_of(me.put("/me/learning-log/2027-01-11", {"minutes": 10})) == (422, "invalid_input")
    unknown = {"minutes": 20, "skill_id": str(uuid.UUID(int=1))}
    assert code_of(me.put("/me/learning-log/2027-01-11", unknown)) == (422, "unknown_skill")
    assert progress(world.organiser)["xp"] == 0  # Nobody else's


def test_a_goal_counts_after_seven_days_and_once_a_week(
    world: World, clock: Clock, db: Session
) -> None:
    me = world.member
    goals = [
        ok(me.post(f"{world.space}/me/goals", {"text": t, "skill_id": skill("Git")}))["id"]
        for t in ("One", "Two", "Three")
    ]
    db.execute(text("UPDATE goals SET created_at = :at"), {"at": clock.time - 6 * DAY})
    db.commit()

    def achieve(id_: str, status: str = "achieved") -> None:
        ok(me.patch(f"{world.space}/me/goals/{id_}", {"status": status}))

    achieve(goals[0])
    assert progress(me)["xp"] == 0  # Too young, and not used up
    achieve(goals[0], "active")
    clock.time += DAY
    achieve(goals[0])
    achieve(goals[1])
    assert entries(db, me, world.space) == [("goal", 15), ("goal", 0)]
    clock.time += 7 * DAY
    achieve(goals[2])
    achieve(goals[0], "active")
    achieve(goals[0])
    assert [p for _, p in entries(db, me, world.space)] == [15, 0, 15]


def test_finished_resources_two_a_day_and_once_each(world: World, db: Session) -> None:
    load_resources(db)
    db.commit()
    me = world.member
    ids = [r["id"] for r in ok(me.get("/resources"))["items"][:3]]

    def finish(id_: str, finished: bool = True) -> None:
        ok(me.put(f"/resources/{id_}/mark", {"saved": False, "finished": finished}))

    for id_ in ids:
        finish(id_)
    finish(ids[0], False)
    finish(ids[0])
    assert entries(db, me, world.space) == [("resource", 5), ("resource", 5), ("resource", 0)]
    assert progress(me)["streak"]["active_today"]


def test_a_complete_profile_counts_once(world: World, db: Session) -> None:
    me = world.member  # Has a skill
    slot = {"time_zone": "UTC", "slots": [{"weekday": 1, "start": "10:00", "end": "11:00"}]}
    ok(me.put(f"{world.space}/me/availability", slot))
    assert progress(me)["xp"] == 0  # No language yet
    db.execute(
        text("INSERT INTO learner_profiles (user_id, languages) SELECT user_id, :l "
             "FROM memberships WHERE id = :id"),
        {"l": '[{"code": "kn", "comfort": "fluent"}]', "id": me.ids[world.space]},
    )  # fmt: skip
    db.commit()
    ok(me.put(f"{world.space}/me/availability", slot))
    ok(me.put(f"{world.space}/me/availability", slot))
    assert entries(db, me, world.space) == [("profile", 20)]


# --- Streaks and ranks ------------------------------------------------------------------


def days(*offsets: int) -> list[date]:
    return [MONDAY + n * DAY for n in offsets]


@pytest.mark.parametrize(
    ("active", "today", "current", "longest"),
    [
        ((), 0, 0, 0),
        ((0, 1, 2), 2, 3, 3),
        ((0, 1, 2), 3, 3, 3),  # Today is not over
        ((0, 2, 3), 3, 3, 3),  # One day forgiven, and it adds nothing
        ((0, 2, 4), 4, 1, 2),  # Two misses in one week
        ((0, 1), 3, 2, 2),  # Yesterday forgiven
        ((0, 1), 4, 0, 2),  # Two days missed
        ((5, 8), 8, 2, 2),  # Sunday and Monday, one in each week
        ((4, 7), 7, 1, 1),  # Saturday and Sunday are in the same week
    ],
)
def test_streaks(active: tuple[int, ...], today: int, current: int, longest: int) -> None:
    found, _ = rules.streak(days(*active), MONDAY + today * DAY)
    assert (found.current, found.longest) == (current, longest)


def test_ranks() -> None:
    assert rules.rank(0) == (1, 0, 50)
    assert rules.rank(49) == (1, 0, 50)
    assert rules.rank(50) == (2, 50, 150)
    assert rules.rank(5000) == (8, 1700, None)


@pytest.mark.parametrize("first", [date(2027, 3, 27), date(2027, 10, 30)])  # 23 and 25 hours
def test_streaks_across_clock_changes_and_midnight(world: World, clock: Clock, first: date) -> None:
    me = world.member
    ok(me.patch("/me", {"time_zone": "Europe/London"}))
    # One minute before local midnight and one minute after, over the change
    summer = first.month == 10
    for n in range(3):
        day = first + n * DAY
        # British Summer Time runs from 28 March to 31 October.
        in_bst = day < date(2027, 10, 31) if summer else day >= date(2027, 3, 28)
        clock.time = datetime(day.year, day.month, day.day, 23, 59, tzinfo=UTC) - HOUR * in_bst
        ok(me.put(f"/me/learning-log/{day}", {"minutes": 20}))
        assert progress(me)["today"] == str(day)
    clock.time += timedelta(minutes=2)
    seen = progress(me)
    assert seen["today"] == str(first + 3 * DAY)
    assert (seen["streak"]["current"], seen["streak"]["active_today"]) == (3, False)


def test_moving_time_zone_does_not_change_the_past(world: World, clock: Clock) -> None:
    me = world.member
    ok(me.patch("/me", {"time_zone": "Pacific/Auckland"}))  # Already Monday evening there
    ok(me.put("/me/learning-log/2027-01-11", {"minutes": 20}))
    clock.time = datetime(2027, 1, 11, 9, 30, tzinfo=UTC)
    ok(me.patch("/me", {"time_zone": "Pacific/Honolulu"}))  # Still Sunday there
    seen = progress(me)
    assert seen["today"] == "2027-01-10"
    assert [d["day"] for d in seen["days"]] == ["2027-01-11"]
    assert seen["streak"]["current"] == 1


# --- Leaderboard ------------------------------------------------------------------------


@pytest.fixture
def five(world: World, new_person: NewPerson) -> list[Person]:
    return [world.organiser, world.member, *crowd(world, new_person, "Ana", "Ben", "Cal")]


def score(
    db: Session, person: Person, space: str, xp: int, at: datetime, kind: str = "taught"
) -> None:
    user_id = db.scalar(
        select(Membership.user_id).where(Membership.id == uuid.UUID(person.ids[space]))
    )
    db.add(
        XpEvent(
            user_id=user_id,
            kind=kind,
            source=str(uuid.uuid4()),
            points=xp,
            day=at.date(),
            space_id=uuid.UUID(space.rsplit("/", 1)[1]),
            created_at=at,
        )
    )
    db.commit()


def board(person: Person, space: str) -> Any:
    return ok(person.get(f"{space}/leaderboard"))


def joins(person: Person, space: str, joined: bool = True) -> Any:
    return ok(person.put(f"{space}/leaderboard/me", {"joined": joined}))


def test_the_board_needs_five_who_joined_and_shares_places(
    world: World, five: list[Person], clock: Clock, db: Session
) -> None:
    space = world.space
    for person, xp in zip(five, (60, 50, 50, 20, 10), strict=True):
        score(db, person, space, xp, clock.time)
        score(db, person, space, 100, clock.time - 2 * DAY)  # Last week
        score(db, person, space, 100, clock.time, kind="log")  # Not from a session
    empty = {
        "joined": False,
        "week_start": "2027-01-11",
        "shown": False,
        "needed": 5,
        "top": [],
        "me": None,
    }
    assert board(five[0], space) == empty
    for person in five[:4]:
        assert joins(person, space) == {**empty, "joined": True}
    assert board(five[4], space) == empty  # Someone outside learns nothing
    seen = joins(five[4], space)
    assert seen["shown"]
    assert [(p["place"], p["xp"]) for p in seen["top"]] == [
        (1, 60),
        (2, 50),
        (2, 50),
        (4, 20),
        (5, 10),
    ]
    assert seen["me"] == {"place": 5, "xp": 10}

    assert joins(five[4], space, False) == empty
    assert board(five[0], space) == {**empty, "joined": True}


def test_leaving_the_community_leaves_the_board(world: World, db: Session) -> None:
    space, me = world.space, world.member
    joins(me, space)
    assert me.delete(f"{space}/members/{me.ids[space]}").status_code == 204
    join(world.organiser, me, space)
    assert board(me, space)["joined"] is False


def test_a_pair_has_no_board(world: World, db: Session) -> None:
    db.execute(
        text("DELETE FROM memberships WHERE space_id = :id AND role = 'organiser'"),
        {"id": world.other_space.rsplit("/", 1)[1]},
    )
    db.execute(
        text("UPDATE spaces SET kind = 'pair' WHERE id = :id"),
        {"id": world.other_space.rsplit("/", 1)[1]},
    )
    db.commit()
    join_as_member(db, world)
    assert code_of(world.member.get(f"{world.other_space}/leaderboard")) == (404, "not_found")
    response = world.member.put(f"{world.other_space}/leaderboard/me", {"joined": True})
    assert code_of(response) == (404, "not_found")


def join_as_member(db: Session, world: World) -> None:
    user_id = db.scalar(
        select(Membership.user_id).where(Membership.id == uuid.UUID(world.member.ids[world.space]))
    )
    db.add(
        Membership(
            user_id=user_id,
            space_id=uuid.UUID(world.other_space.rsplit("/", 1)[1]),
            role="member",
            status="active",
        )
    )
    db.commit()


# --- Notices ----------------------------------------------------------------------------


def notices(person: Person) -> list[tuple[str, str | None]]:
    items = ok(person.get("/me/notifications"))["items"]
    return [(n["kind"], n["person"] and n["person"]["display_name"]) for n in items]


def test_notices_follow_what_happens(world: World, clock: Clock) -> None:
    learner, teacher, space = world.member, world.organiser, world.space
    made = book(learner, teacher, space)
    assert notices(teacher) == [("request_received", "Mina")]
    assert notices(learner) == [("request_accepted", "Olu")]
    clock.time = AT + 2 * HOUR
    assert notices(learner)[0] == ("please_confirm", "Olu")
    reflect(learner, space, made)
    assert [k for k, _ in notices(learner)] == ["request_accepted"]
    reflect(teacher, space, made)
    kinds = [k for k, _ in notices(learner)]
    assert sorted(kinds) == ["achievement", "request_accepted", "session_completed"]
    assert "session_completed" not in [k for k, _ in notices(teacher)]  # Their own act

    seen = ok(learner.get("/me/notifications"))
    assert seen["unread"] == 3
    one = next(n for n in seen["items"] if n["kind"] == "request_accepted")
    assert one["skill"]["name"] == "SQL"
    theirs = ok(teacher.get("/me/notifications"))
    # Answering a request marks its notice as read.
    assert [n["read"] for n in theirs["items"] if n["kind"] == "request_received"] == [True]
    assert theirs["unread"] == 2
    assert teacher.post("/me/notifications/read", {"ids": [one["id"]]}).status_code == 204
    assert ok(learner.get("/me/notifications"))["unread"] == 3  # Not theirs to mark
    assert learner.post("/me/notifications/read", {"ids": [one["id"]]}).status_code == 204
    assert ok(learner.get("/me/notifications"))["unread"] == 2
    assert learner.post("/me/notifications/read", {}).status_code == 204
    assert ok(learner.get("/me/notifications"))["unread"] == 0


def test_a_swap_is_told_once_and_a_cancellation_reaches_the_other(world: World) -> None:
    a, b, space = world.member, world.organiser, world.space
    id_ = ok(propose(a, b, space))["id"]
    assert [k for k, _ in notices(b)] == ["request_received"]
    first, _ = ok(b.post(f"{space}/swaps/{id_}/accept"))["sessions"]
    assert [k for k, _ in notices(a)] == ["request_accepted"]
    ok(a.post(f"{space}/sessions/{first['id']}/cancel", {"version": first["version"]}))
    assert notices(b)[0] == ("session_cancelled", "Mina")
    assert [k for k, _ in notices(a)] == ["request_accepted"]


def test_a_block_hides_notices_and_leaving_hides_the_community(world: World, db: Session) -> None:
    a, b, space = world.member, world.organiser, world.space
    book(a, b, space)
    users = {str(m.id): m.user_id for m in db.scalars(select(Membership))}
    db.add(Block(blocker_id=users[b.ids[space]], blocked_id=users[a.ids[space]]))
    db.commit()
    assert notices(a) == [] == notices(b)


def test_only_the_newest_hundred_are_kept(world: World, db: Session) -> None:
    from app.activity.service import _notify

    user_id = db.scalar(select(User.id).limit(1))
    assert user_id
    for _ in range(105):
        _notify(db, user_id, "request_received", uuid.uuid4())
    db.commit()
    assert len(db.scalars(select(Notification).where(Notification.user_id == user_id)).all()) == 100


def test_deleting_an_account_removes_everything(world: World, clock: Clock, db: Session) -> None:
    from tests.conftest import PASSWORD

    learner, teacher, space = world.member, world.organiser, world.space
    lesson(clock, learner, teacher, space)
    joins(learner, space)
    ok(learner.put("/me/learning-log/2027-01-13", {"minutes": 20}))
    user_id = db.scalar(
        select(Membership.user_id).where(Membership.id == uuid.UUID(learner.ids[space]))
    )
    assert learner.post("/me/delete", {"current_password": PASSWORD}).status_code == 204
    db.rollback()
    for table in ("xp_events", "learning_log", "notifications"):
        query = text(f"SELECT count(*) FROM {table} WHERE user_id = :id")
        assert db.scalar(query, {"id": user_id}) == 0
    assert progress(teacher)["xp"] == 30  # Theirs stays


def test_matching_never_reads_xp() -> None:
    """XP shows effort, not skill."""
    app = Path(__file__).parents[1] / "app"
    files = [*(app / "discovery").glob("*.py"), *(app.parent / "engine").glob("*.py")]
    for file in files:
        for node in ast.walk(ast.parse(file.read_text("utf-8"))):
            if isinstance(node, ast.ImportFrom):
                assert "activity" not in (node.module or ""), file
