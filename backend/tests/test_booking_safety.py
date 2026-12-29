"""Criteria 3.2 to 3.5 against real PostgreSQL, with real simultaneous transactions.

Each attempt has its own connection. A barrier releases them together. The stored rows are
checked as well as the answers.
"""

import uuid
from collections import Counter
from collections.abc import Callable, Iterator
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
from typing import Any

import pytest
from sqlalchemy import Engine, create_engine, event, func, select, text
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session, sessionmaker

from app.accounts import service as accounts
from app.errors import Problem
from app.models import Booking, LearningSession, Membership, Seat, User
from app.sessions import asking, service
from tests.booking import AT, HOUR, ask, book, events, limit, offers, ok, propose, stored, when
from tests.conftest import (
    TEST_DATABASE_URL,
    Clock,
    NewPerson,
    Person,
    World,
    code_of,
    crowd,
    join,
)

Work = Callable[[Session], Any]


@pytest.fixture(autouse=True)
def profiles(world: World, clock: Clock) -> None:
    offers(world.organiser, world.space, "SQL")
    offers(world.member, world.space, "Git")
    limit(world.organiser, world.space, 20)


@pytest.fixture
def crowded(app: Any) -> Iterator[sessionmaker[Session]]:
    """Fifty connections of their own, so that nothing waits in the application's pool."""
    engine = create_engine(TEST_DATABASE_URL, pool_size=50, max_overflow=0)
    yield sessionmaker(engine, expire_on_commit=False)
    engine.dispose()


def at_once(factory: sessionmaker[Session], pool: ThreadPoolExecutor, *works: Work) -> list[str]:
    """Run each in its own transaction. All have begun before any continues."""
    barrier = Barrier(len(works))

    def run(work: Work) -> str:
        with factory() as session:
            session.execute(text("SELECT 1"))
            barrier.wait(timeout=20)
            try:
                work(session)
                session.commit()
            except Problem as problem:
                return problem.code
            except OperationalError as error:
                # PostgreSQL stopped one of two that waited for each other. The API answers
                # `try_again`. With the application's own locks this must never happen.
                if getattr(error.orig, "sqlstate", None) != "40P01":
                    raise
                return "try_again"
            return "done"

    return list(pool.map(run, works))


def as_member(user: uuid.UUID, space: str, work: Callable[[Session, Membership], Any]) -> Work:
    space_id = uuid.UUID(space.split("/")[-1])
    return lambda s: work(s, accounts.find_membership(s, user, space_id))


def many_members(db: Session, space: str, count: int) -> list[uuid.UUID]:
    users = [
        User(
            display_name=f"P{n}",
            email=f"p{n}@example.com",
            password_hash="x",
            time_zone="UTC",
            is_sample=False,
        )
        for n in range(count)
    ]
    db.add_all(users)
    db.flush()
    space_id = uuid.UUID(space.split("/")[-1])
    db.add_all(Membership(user_id=u.id, space_id=space_id, role="member") for u in users)
    ids = [u.id for u in users]
    db.commit()
    return ids


def user_of(db: Session, person: Person, space: str) -> uuid.UUID:
    return db.get_one(Membership, uuid.UUID(person.ids[space])).user_id


def active(db: Session, model: Any, session_id: str) -> int:
    query = select(func.count()).select_from(model)
    query = query.where(model.session_id == uuid.UUID(session_id), model.status == "active")
    return db.scalar(query) or 0


# --- The last seat (3.2) ----------------------------------------------------------------


@pytest.mark.parametrize("part", range(4))
def test_fifty_people_and_one_last_seat(
    world: World, db: Session, crowded: sessionmaker[Session], part: int
) -> None:
    """Twenty-five runs in each part, which makes 100."""
    made = book(world.member, world.organiser, world.space, seats=2)
    users = many_members(db, world.space, 50)
    id_ = uuid.UUID(made["id"])
    joins = [as_member(u, world.space, lambda s, me: service.join(s, me, id_)) for u in users]
    with ThreadPoolExecutor(50) as pool:
        for _ in range(25):
            answers = Counter(at_once(crowded, pool, *joins))
            assert answers == {"done": 1, "session_full": 49}
            db.rollback()
            assert active(db, Seat, made["id"]) == 2
            assert active(db, Booking, made["id"]) == 3
            assert events(db)["seat.joined"] == 1
            # Take the seat back for the next run.
            for table in ("seats", "bookings"):
                newest = f"SELECT id FROM {table} ORDER BY created_at DESC LIMIT 1"
                db.execute(text(f"DELETE FROM {table} WHERE id IN ({newest})"))
            db.execute(text("ALTER TABLE events DISABLE TRIGGER USER"))
            db.execute(text("DELETE FROM events WHERE type = 'seat.joined'"))
            db.execute(text("ALTER TABLE events ENABLE TRIGGER USER"))
            db.commit()


def test_the_last_seat_through_the_api(world: World, new_person: NewPerson, db: Session) -> None:
    people = crowd(world, new_person, *(f"P{n}" for n in range(20)))
    for n in range(3):
        made = book(world.member, world.organiser, world.space, AT + n * 2 * HOUR, seats=2)
        path = f"{world.space}/sessions/{made['id']}/seats"
        with ThreadPoolExecutor(20) as pool:
            barrier = Barrier(20)

            def go(person: Person, path: str = path, barrier: Barrier = barrier) -> int:
                barrier.wait(timeout=20)
                return int(person.post(path).status_code)

            assert Counter(pool.map(go, people)) == {201: 1, 409: 19}
        assert active(db, Seat, made["id"]) == 2


# --- Two things at once (3.3) -----------------------------------------------------------


@pytest.mark.parametrize("guard", ["everything", "only the constraint"])
@pytest.mark.parametrize("part", range(4))
def test_one_person_is_never_booked_twice(
    world: World,
    db: Session,
    crowded: sessionmaker[Session],
    monkeypatch: pytest.MonkeyPatch,
    part: int,
    guard: str,
) -> None:
    """Twenty-five runs in each part, which makes 100, across two spaces.

    One person joins sessions in both spaces, and accepts a request, all at overlapping times.
    The second kind removes the application's own checks, to show that the database is enough.
    """
    me = world.member
    join(world.stranger, me, world.other_space)
    offers(world.stranger, world.other_space, "Rust")
    others = many_members(db, world.space, 1) + many_members_named(db, world.other_space)
    if guard == "only the constraint":
        monkeypatch.setattr(accounts, "lock_users", lambda *_: None)
        monkeypatch.setattr(service, "is_booked", lambda *_: False)

    def session_in(space: str, teacher: Person, name: str, at: Any, learner: uuid.UUID) -> str:
        with crowded.begin() as s:
            asker = accounts.find_membership(s, learner, uuid.UUID(space.split("/")[-1]))
            wanted = asking.Wanted(uuid.UUID(when(name=name)["skill_id"]), at, 60)
            asked = asking.send_request(s, asker, uuid.UUID(teacher.ids[space]), wanted, None)
        with crowded.begin() as s:
            space_id = uuid.UUID(space.split("/")[-1])
            host = accounts.find_membership(s, user_of(s, teacher, space), space_id)
            made = asking.accept(s, host, asked.id)
            made.seat_count = 3
        return str(made.id)

    here = session_in(world.space, world.organiser, "SQL", AT, others[0])
    there = session_in(world.other_space, world.stranger, "Rust", AT + HOUR / 2, others[1])
    mine = user_of(db, me, world.space)
    with crowded.begin() as s:
        space_id = uuid.UUID(world.space.split("/")[-1])
        asker = accounts.find_membership(s, others[0], space_id)
        wanted = asking.Wanted(uuid.UUID(when(name="Git")["skill_id"]), AT + HOUR / 4, 60)
        # They have a session of their own by then, which is not what is tested here.
        s.execute(text("UPDATE bookings SET status = 'released'"))
        asked = asking.send_request(s, asker, uuid.UUID(me.ids[world.space]), wanted, None)

    works = [
        as_member(mine, world.space, lambda s, m: service.join(s, m, uuid.UUID(here))),
        as_member(mine, world.other_space, lambda s, m: service.join(s, m, uuid.UUID(there))),
        as_member(mine, world.space, lambda s, m: asking.accept(s, m, asked.id)),
    ]
    with ThreadPoolExecutor(6) as pool:
        for _ in range(25):
            answers = at_once(crowded, pool, *works, *works)
            db.rollback()
            count = select(func.count()).select_from(Booking)
            booked = db.scalar(count.where(Booking.user_id == mine, Booking.status == "active"))
            assert booked == 1, answers
            assert answers.count("done") == 1, answers
            assert guard == "only the constraint" or "try_again" not in answers
            # Undo it for the next run.
            undo(db, asked.id)
            db.commit()


def undo(db: Session, request_id: uuid.UUID) -> None:
    """Remove everything that came after a request, and let it be accepted again."""
    asked = {"id": request_id}
    since = "(SELECT created_at FROM requests WHERE id = :id)"
    db.execute(text(f"DELETE FROM bookings WHERE created_at > {since}"), asked)
    db.execute(text(f"DELETE FROM seats WHERE created_at > {since}"), asked)
    db.execute(text("DELETE FROM sessions WHERE request_id = :id"), asked)
    db.execute(text("ALTER TABLE requests DISABLE TRIGGER USER"))
    db.execute(text("UPDATE requests SET status = 'pending' WHERE id = :id"), asked)
    db.execute(text("ALTER TABLE requests ENABLE TRIGGER USER"))


def many_members_named(db: Session, space: str) -> list[uuid.UUID]:
    user = User(
        display_name="Zed",
        email="zed@example.com",
        password_hash="x",
        time_zone="UTC",
        is_sample=False,
    )
    db.add(user)
    db.flush()
    db.add(Membership(user_id=user.id, space_id=uuid.UUID(space.split("/")[-1]), role="member"))
    id_ = user.id
    db.commit()
    return [id_]


# --- Forced failures while confirming a swap (3.4) --------------------------------------

WRITES = ("INSERT", "UPDATE", "DELETE")


class Fault(Exception):
    pass


@pytest.mark.parametrize("how", ["error", "connection lost"])
def test_a_failure_at_any_step_of_a_swap_leaves_nothing(
    world: World, db: Session, engine: Engine, app: Any, how: str
) -> None:
    """Fail after each write in turn, and then at the commit. A last attempt succeeds."""
    me, other, space = world.member, world.organiser, world.space
    swap_id = ok(propose(me, other, space))["id"]
    before = stored(db)
    db.rollback()
    seen: list[str] = []
    fail_at = 0

    def after(conn: Any, cursor: Any, statement: str, *_: Any) -> None:
        if statement.lstrip().upper().startswith(WRITES):
            seen.append(statement.split("(")[0].strip()[:40])
            if len(seen) == fail_at:
                fail(conn)

    def committing(conn: Any) -> None:
        if fail_at == -1:
            fail(conn)

    def fail(conn: Any) -> None:
        if how == "error":
            raise Fault
        pid = conn.connection.dbapi_connection.info.backend_pid
        with app.state.killer.connect() as killer:
            killer.execute(text("SELECT pg_terminate_backend(:p, 2000)"), {"p": pid})
        conn.connection.dbapi_connection.execute("SELECT 1")

    app.state.killer = create_engine(TEST_DATABASE_URL)
    event.listen(engine, "after_cursor_execute", after)
    event.listen(engine, "commit", committing)
    try:
        path = f"{space}/swaps/{swap_id}/accept"
        fail_at, steps = 1, 0
        while True:
            seen.clear()
            response = other.post(path)
            if response.status_code == 201:
                break
            assert response.status_code in {500, 503}, response.text
            assert stored(db) == before, seen
            db.rollback()
            steps, fail_at = fail_at, fail_at + 1
        # That attempt had no failure left. The next one fails only at the commit.
        assert steps == len(seen)
        assert steps >= 15  # Swap, requests, sessions, seats, bookings, events and the key
        for table in ("swaps", "requests", "sessions", "seats", "bookings", "events"):
            assert any(table in statement for statement in seen), table
        fail_at = 0
        second = ok(propose(me, other, space, ("SQL", AT + 5 * HOUR), ("Git", AT + 7 * HOUR)))
        before = stored(db)
        db.rollback()
        fail_at = -1
        assert other.post(f"{space}/swaps/{second['id']}/accept").status_code in {500, 503}
        fail_at = 0
        assert stored(db) == before
    finally:
        event.remove(engine, "after_cursor_execute", after)
        event.remove(engine, "commit", committing)
        app.state.killer.dispose()
    assert events(db)["session.confirmed"] == 2
    assert db.scalar(select(func.count()).select_from(LearningSession)) == 2


def test_a_swap_is_refused_if_only_one_half_fits(world: World, db: Session) -> None:
    me, other, space = world.member, world.organiser, world.space
    ana = world.stranger
    join(other, ana, space)
    swap_id = ok(propose(me, other, space))["id"]
    book(ana, other, space, AT + 2 * HOUR)  # Takes the time of the second half
    before = stored(db)
    refused = other.post(f"{space}/swaps/{swap_id}/accept")
    assert code_of(refused) == (409, "already_booked")
    assert stored(db) == before


# --- The same request many times at once (3.5) ------------------------------------------


@pytest.mark.parametrize("_", range(5))
def test_ten_simultaneous_repeats_make_one_session(world: World, db: Session, _: int) -> None:
    me, other, space = world.member, world.organiser, world.space

    def ten(person: Person, path: str, body: Any = None) -> Any:
        key = {"Idempotency-Key": str(uuid.uuid4())}
        barrier = Barrier(10)

        def go(_: int) -> Any:
            barrier.wait(timeout=20)
            return person.post(f"{space}{path}", body, headers=key)

        with ThreadPoolExecutor(10) as pool:
            answers = list(pool.map(go, range(10)))
        assert {a.status_code for a in answers} == {201}, [a.text for a in answers]
        assert len({a.text for a in answers}) == 1
        return answers[0].json()

    asked = ten(me, "/requests", {"to": other.ids[space], **when()})
    ten(other, f"/requests/{asked['id']}/accept")
    assert db.scalar(select(func.count()).select_from(LearningSession)) == 1
    found = events(db)
    assert (found["request.sent"], found["session.confirmed"]) == (1, 1)


# --- Other things that can happen at the same moment ------------------------------------


@pytest.mark.parametrize("_", range(8))
def test_only_one_answer_wins(world: World, db: Session, _: int) -> None:
    me, other, space = world.member, world.organiser, world.space
    path = f"{space}/requests/{ok(ask(me, other, space))['id']}"
    calls: list[Callable[[], Any]] = [
        lambda: other.post(f"{path}/accept"),
        lambda: other.post(f"{path}/decline"),
        lambda: me.post(f"{path}/withdraw"),
        lambda: other.post(f"{path}/counter", {"starts_at": (AT + 3 * HOUR).isoformat()}),
    ]
    answers = run_together(*calls)
    assert sorted(answers)[1:] == [409, 409, 409], answers
    done = events(db)
    ended = sum(done[f"request.{s}"] for s in ("accepted", "declined", "withdrawn"))
    assert ended == 1


def run_together(*calls: Callable[[], Any]) -> list[int]:
    barrier = Barrier(len(calls))

    def go(call: Callable[[], Any]) -> int:
        barrier.wait(timeout=20)
        return int(call().status_code)

    with ThreadPoolExecutor(len(calls)) as pool:
        return list(pool.map(go, calls))


@pytest.mark.parametrize("_", range(8))
def test_joining_while_the_teacher_cancels(
    world: World, new_person: NewPerson, db: Session, _: int
) -> None:
    """Either the teacher is told to look again, or the person cannot join."""
    [ana] = crowd(world, new_person, "Ana")
    made = book(world.member, world.organiser, world.space, seats=2)
    path = f"{world.space}/sessions/{made['id']}"
    answers = run_together(
        lambda: ana.post(f"{path}/seats"),
        lambda: world.organiser.post(f"{path}/cancel", {"version": made["version"]}),
    )
    assert sorted(answers) in ([200, 409], [201, 409]), answers
    status = db.get_one(LearningSession, uuid.UUID(made["id"])).status
    count = active(db, Booking, made["id"])
    assert (status, count) in {("cancelled", 0), ("confirmed", 3)}


@pytest.mark.parametrize("what", ["accept", "join", "swap", "ask"])
@pytest.mark.parametrize("_", range(6))
def test_booking_with_someone_who_is_leaving(
    world: World, new_person: NewPerson, db: Session, what: str, _: int
) -> None:
    """Whoever is first, nobody keeps a coming session or a request with someone who left."""
    [ana] = crowd(world, new_person, "Ana")
    me, space = world.organiser, world.space
    offers(ana, space, "Figma")
    calls: dict[str, Callable[[], Any]] = {}
    if what == "accept":
        id_ = ok(ask(ana, me, space))["id"]
        calls[what] = lambda: me.post(f"{space}/requests/{id_}/accept")
    elif what == "swap":
        id_ = ok(propose(ana, me, space, ("SQL", AT), ("Figma", AT + 2 * HOUR)))["id"]
        calls[what] = lambda: me.post(f"{space}/swaps/{id_}/accept")
    elif what == "ask":
        calls[what] = lambda: ask(me, ana, space, name="Figma")
    else:
        made = book(world.member, me, space, seats=2)
        calls[what] = lambda: ana.post(f"{space}/sessions/{made['id']}/seats")
    path = f"{space}/members/{ana.ids[space]}"
    booked, left = run_together(calls[what], lambda: ana.delete(path))
    assert left == 204
    assert booked in {201, 404, 409}
    gone = uuid.UUID(ana.ids[space])
    user = db.get_one(Membership, gone).user_id
    query = select(func.count()).select_from(Booking)
    assert db.scalar(query.where(Booking.user_id == user, Booking.status == "active")) == 0
    waiting = text("SELECT count(*) FROM requests WHERE status = 'pending'")
    assert db.scalar(waiting) == 0
    teaching = select(func.count()).select_from(LearningSession)
    teaching = teaching.where(LearningSession.teacher_id == gone)
    assert db.scalar(teaching.where(LearningSession.status == "confirmed")) == 0


@pytest.mark.parametrize("_", range(5))
def test_a_weekly_limit_holds_at_the_same_moment(
    world: World, new_person: NewPerson, db: Session, _: int
) -> None:
    teacher, space = world.organiser, world.space
    limit(teacher, space, 2)
    people = crowd(world, new_person, *(f"P{n}" for n in range(6)))
    ids = [ok(ask(p, teacher, space, AT + n * HOUR))["id"] for n, p in enumerate(people)]
    answers = run_together(*(lambda i=i: teacher.post(f"{space}/requests/{i}/accept") for i in ids))
    assert Counter(answers) == {201: 2, 409: 4}


# --- Deadlocks --------------------------------------------------------------------------


@pytest.mark.parametrize(("failures", "status"), [(1, 201), (2, 201), (3, 409)])
def test_a_deadlock_is_retried_twice(
    world: World, db: Session, monkeypatch: pytest.MonkeyPatch, failures: int, status: int
) -> None:
    class Deadlock(Exception):
        sqlstate = "40P01"

    left = failures
    real = service.confirm

    def confirm(*args: Any) -> Any:
        nonlocal left
        made = real(*args)
        if left:
            left -= 1
            raise OperationalError("", {}, Deadlock())
        return made

    monkeypatch.setattr(service, "confirm", confirm)
    asked = ok(ask(world.member, world.organiser, world.space))
    response = world.organiser.post(f"{world.space}/requests/{asked['id']}/accept")
    assert response.status_code == status
    if status == 409:
        assert response.json()["code"] == "try_again"
    count = db.scalar(select(func.count()).select_from(LearningSession))
    assert count == (status == 201)
    assert events(db)["session.confirmed"] == count


def test_a_retry_reads_the_body_again(
    world: World, monkeypatch: pytest.MonkeyPatch, db: Session
) -> None:
    class Busy(Exception):
        sqlstate = "40001"

    calls: list[Any] = []
    real = asking.send_request

    def send(*args: Any) -> Any:
        calls.append(args[-1])
        made = real(*args)
        if len(calls) == 1:
            raise OperationalError("", {}, Busy())
        return made

    monkeypatch.setattr(asking, "send_request", send)
    ok(ask(world.member, world.organiser, world.space, message="Hello"))
    assert calls == ["Hello", "Hello"]
    assert events(db)["request.sent"] == 1
