"""The whole learning journey, through the API: from an empty account to a completed session."""

from typing import Any

from sqlalchemy.orm import Session

from tests.booking import AT, HOUR, cancel, events, ok, propose, when
from tests.conftest import Clock, NewPerson, Person, invite, skill


def test_the_learning_journey(new_person: NewPerson, clock: Clock, db: Session) -> None:
    # An organiser starts a space, and three people join it with a code.
    olu, mina, ana, bo = (new_person(name) for name in ("Olu", "Mina", "Ana", "Bo"))
    made = ok(olu.post("/spaces", {"name": "Data club", "time_zone": "Asia/Kolkata"}))
    space = f"/spaces/{made['id']}"
    olu.ids[space] = made["my_membership_id"]
    code = invite(olu, space)["code"]
    for person in (mina, ana, bo):
        joined = ok(person.post("/invites/accept", {"code": code}))
        person.ids[space] = joined["my_membership_id"]

    # Each says what they know, what they want and when they are free.
    def profile(person: Person, teaches: str, learns: str | None) -> None:
        row: dict[str, Any] = {"skill_id": skill(teaches), "direction": "teach", "level": 3}
        ok(person.post(f"{space}/me/skills", row))
        if learns:
            row = {"skill_id": skill(learns), "direction": "learn", "level": 0, "target_level": 2}
            ok(person.post(f"{space}/me/skills", row))
        week = {"weekday": 2, "start": "23:00", "end": "23:59"}
        slots = [week, {"weekday": 3, "start": "00:00", "end": "02:00"}]
        body = {"time_zone": "Asia/Kolkata", "slots": slots}
        ok(person.put(f"{space}/me/availability", body))

    profile(mina, "Git", "SQL")
    profile(ana, "SQL", None)
    profile(bo, "SQL", "Git")

    # Mina finds people who can teach SQL, and why. Bo could also swap.
    found = ok(mina.get(f"{space}/suggestions"))["items"]
    assert [i["person"]["display_name"] for i in found] == ["Bo", "Ana"]
    assert "can_swap" in {r["code"] for r in found[0]["reasons"]}

    # She asks Ana. Ana suggests another time, and Mina agrees.
    at = AT + HOUR / 2  # Midnight in Kolkata
    asked = ok(mina.post(f"{space}/requests", {"to": ana.ids[space], **when(at)}))
    later = {"starts_at": (at + HOUR).isoformat(), "message": "Can we start an hour later?"}
    answer = ok(ana.post(f"{space}/requests/{asked['id']}/counter", later))
    booked = ok(mina.post(f"{space}/requests/{answer['id']}/accept"))
    assert booked["teacher"]["display_name"] == "Ana"

    # Ana opens another seat, and Olu takes it.
    path = f"{space}/sessions/{booked['id']}"
    ok(ana.patch(path, {"version": booked["version"], "seat_count": 2, "agenda": "Joins"}))
    [open_] = ok(olu.get(f"{space}/sessions/open"))["items"]
    ok(olu.post(f"{space}/sessions/{open_['id']}/seats"))

    # Something comes up. Ana sees whom she affects, and cancels.
    result = cancel(db, ana, space, booked["id"])
    assert [p["display_name"] for p in result["affected"]] == ["Mina", "Olu"]
    [other] = ok(mina.get(f"{path}/replacements"))["items"]
    assert (other["person"]["display_name"], other["time_changes"]) == ("Bo", False)

    # Mina offers Bo a swap instead, starting at the same time.
    start = at + HOUR
    proposed = ok(propose(mina, bo, space, ("SQL", start), ("Git", start + 48 * HOUR)))
    first, second = ok(bo.post(f"{space}/swaps/{proposed['id']}/accept"))["sessions"]

    # Both sessions take place, and both people say so.
    clock.time = start + 50 * HOUR
    for session, learner in ((first, mina), (second, bo)):
        for person in (mina, bo):
            body: dict[str, Any] = {"happened": True, "note": "Went well"}
            if person is learner:
                body["new_level"] = 2
            done = ok(person.post(f"{space}/sessions/{session['id']}/reflections", body))
        assert done["status"] == "completed"

    # Mina reached her goal. SQL is now something she could teach, once she opens it.
    mine = ok(mina.get(f"{space}/me/skills"))
    rows = {row["skill"]["name"]: row for row in mine["items"]}
    assert (rows["SQL"]["direction"], rows["SQL"]["level"]) == ("teach", 2)
    assert rows["SQL"]["open_to_requests"] is False
    ok(mina.patch(f"{space}/me/skills/{rows['SQL']['id']}", {"open_to_requests": True}))

    # Her graph shows it, her suggestions have moved on, and the organiser sees nothing waiting.
    graph = ok(mina.get(f"{space}/graph?lens=completed"))
    assert [p["display_name"] for p in graph["people"]] == ["Bo"]
    assert {c["i_teach"] for c in graph["connections"]} == {True, False}
    assert ok(mina.get(f"{space}/suggestions"))["items"] == []
    assert ok(olu.get(f"{space}/organiser/unanswered"))["items"] == []
    assert events(db)["session.completed"] == 2
