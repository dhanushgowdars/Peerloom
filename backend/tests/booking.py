"""Steps that the session tests share. The clock is set, so every date here is fixed."""

import uuid
from collections import Counter
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Booking, Event, LearningSession, Membership, Seat
from tests.conftest import Person, skill

NOW = datetime(2027, 1, 11, 9, 0, tzinfo=UTC)  # A Monday
AT = datetime(2027, 1, 13, 18, 0, tzinfo=UTC)  # That Wednesday
HOUR = timedelta(hours=1)


def offers(person: Person, space: str, *names: str, level: int = 3, **more: Any) -> None:
    for name in names:
        body = {"skill_id": skill(name), "direction": "teach", "level": level, **more}
        response = person.post(f"{space}/me/skills", body)
        assert response.status_code == 201, response.text


def wants(person: Person, space: str, name: str, level: int = 0, target: int = 2) -> None:
    body = {"skill_id": skill(name), "direction": "learn", "level": level, "target_level": target}
    assert person.post(f"{space}/me/skills", body).status_code == 201


def free(person: Person, space: str, *slots: tuple[int, str, str], zone: str = "UTC") -> None:
    body = {"time_zone": zone, "slots": [dict(weekday=d, start=a, end=b) for d, a, b in slots]}
    assert person.put(f"{space}/me/availability", body).status_code == 200


def limit(person: Person, space: str, sessions: int) -> None:
    assert person.patch(f"{space}/me", {"weekly_limit": sessions}).status_code == 200


def when(at: datetime = AT, minutes: int = 60, name: str = "SQL") -> dict[str, Any]:
    return {"skill_id": skill(name), "starts_at": at.isoformat(), "minutes": minutes}


def keyed(key: str | None) -> dict[str, Any]:
    return {"headers": {"Idempotency-Key": key}} if key else {}


def ask(
    me: Person,
    teacher: Person,
    space: str,
    at: datetime = AT,
    minutes: int = 60,
    name: str = "SQL",
    key: str | None = None,
    **more: Any,
) -> Any:
    body = {"to": teacher.ids[space], **when(at, minutes, name), **more}
    return me.post(f"{space}/requests", body, **keyed(key))


def ok(response: Any) -> Any:
    assert response.status_code in {200, 201}, response.text
    return response.json()


def book(
    learner: Person,
    teacher: Person,
    space: str,
    at: datetime = AT,
    minutes: int = 60,
    name: str = "SQL",
    seats: int = 1,
) -> Any:
    """A confirmed session, asked for and accepted in the usual way."""
    asked = ok(ask(learner, teacher, space, at, minutes, name))
    made = ok(teacher.post(f"{space}/requests/{asked['id']}/accept"))
    if seats > 1:
        path = f"{space}/sessions/{made['id']}"
        made = ok(teacher.patch(path, {"version": made["version"], "seat_count": seats}))
    return made


def propose(
    me: Person,
    other: Person,
    space: str,
    learn: tuple[str, datetime] = ("SQL", AT),
    teach: tuple[str, datetime] = ("Git", AT + 2 * HOUR),
    key: str | None = None,
) -> Any:
    body = {
        "to": other.ids[space],
        "learn": when(learn[1], name=learn[0]),
        "teach": when(teach[1], name=teach[0]),
        "message": "Shall we swap?",
    }
    return me.post(f"{space}/swaps", body, **keyed(key))


def swap(me: Person, other: Person, space: str) -> tuple[Any, Any, str]:
    """An accepted swap: what I learn, what I teach, and the swap itself."""
    proposed = ok(propose(me, other, space))
    first, second = ok(other.post(f"{space}/swaps/{proposed['id']}/accept"))["sessions"]
    return first, second, str(proposed["id"])


def cancel(db: Session, person: Person, space: str, session_id: str) -> Any:
    """Cancel, and check the promise of criterion 3.6: the preview names exactly the right people.

    What really happened is worked out from the stored rows, not from the answer.
    """
    path = f"{space}/sessions/{session_id}"
    before = involved(db, session_id)
    preview = ok(person.get(f"{path}/cancellation-preview"))
    result = ok(person.post(f"{path}/cancel", {"version": preview["version"]}))
    after = involved(db, session_id)
    me = person.ids[space]
    row = db.get_one(LearningSession, uuid.UUID(session_id), populate_existing=True)
    # People who lost a booking, and a teacher who lost a learner
    lost = {id_ for id_ in before if id_ not in after}
    if str(row.teacher_id) != me:
        lost.add(str(row.teacher_id))
    lost.discard(me)
    assert {p["id"] for p in preview["affected"]} == lost
    assert result["affected"] == preview["affected"]
    assert result["session_ends"] == preview["session_ends"] == (row.status == "cancelled")
    assert me not in after
    return result


def involved(db: Session, session_id: str) -> set[str]:
    """Memberships of everyone with an active booking for a session."""
    db.rollback()
    row = db.get_one(LearningSession, uuid.UUID(session_id), populate_existing=True)
    query = (
        select(Membership.id)
        .join(Booking, Booking.user_id == Membership.user_id)
        .where(Membership.space_id == row.space_id, Booking.session_id == row.id)
        .where(Booking.status == "active")
    )
    return {str(id_) for id_ in db.scalars(query)}


def events(db: Session) -> Counter[str]:
    db.rollback()
    return Counter(db.scalars(select(Event.type)))


def stored(db: Session) -> dict[str, Any]:
    """Everything about sessions, to compare before and after."""
    db.rollback()
    tables = [LearningSession.__table__, Seat.__table__, Booking.__table__, Event.__table__]
    names = ["requests", "swaps", "reflections", "member_skills"]
    metadata = LearningSession.metadata
    return {
        table.name: sorted(map(repr, db.execute(select(table))))
        for table in [*tables, *(metadata.tables[name] for name in names)]
    }
