"""Steps that the discovery tests share."""

import json
import uuid
from datetime import timedelta
from typing import Any

from sqlalchemy import text
from sqlalchemy.orm import Session

from app.models import User
from tests.booking import ok
from tests.conftest import Person, skill

HIDDEN = {"languages", "country", "city", "institution", "department"}


def teach(name: str = "SQL", level: int = 3) -> dict[str, Any]:
    return {"skill_id": skill(name), "direction": "teach", "level": level}


def learn(
    name: str = "SQL", level: int = 0, target: int = 2, together: bool = False
) -> dict[str, Any]:
    return {
        "skill_id": skill(name),
        "direction": "learn",
        "level": level,
        "target_level": target,
        "study_together": together,
    }


def profile(name: str, *skills: dict[str, Any], show: str = "", times: str = "") -> dict[str, Any]:
    return {
        "public_name": name,
        "show": {field: field in show.split() for field in sorted(HIDDEN)},
        "usual_times": times.split(),
        "skills": list(skills),
    }


def opt_in(person: Person, name: str, *skills: dict[str, Any], **more: str) -> str:
    """Switch discovery on. The public id is not told to its owner, so it is read from the row."""
    ok(person.put("/me/discovery", profile(name, *skills, **more)))
    with person.client.app.state.session_factory() as db:  # type: ignore[attr-defined]
        query = text(
            "SELECT public_id FROM discovery_profiles d JOIN users u ON u.id = d.user_id"
            " WHERE u.email = :email"
        )
        person.ids["public"] = str(db.scalar(query, {"email": person.email}))
    return person.ids["public"]


def about(db: Session, person: Person, **facts: Any) -> None:
    """What the page "About me" would save."""
    if name := facts.pop("institution", None):
        facts["institution_id"] = uuid.uuid5(uuid.NAMESPACE_DNS, name)
        db.execute(
            text(
                "INSERT INTO institutions (id, name, country_code) VALUES (:id, :name, 'IN')"
                " ON CONFLICT DO NOTHING"
            ),
            {"id": facts["institution_id"], "name": name},
        )
    spoken = facts.pop("languages", {})
    facts["languages"] = json.dumps([{"code": c, "comfort": how} for c, how in spoken.items()])
    facts["user_id"] = user_id(db, person)
    names = ", ".join(facts)
    values = ", ".join(f"CAST(:{n} AS jsonb)" if n == "languages" else f":{n}" for n in facts)
    db.execute(text(f"INSERT INTO learner_profiles ({names}) VALUES ({values})"), facts)
    db.commit()


def user_id(db: Session, person: Person) -> uuid.UUID:
    id_ = db.scalar(text("SELECT id FROM users WHERE email = :email"), {"email": person.email})
    assert isinstance(id_, uuid.UUID)
    return id_


def zone(person: Person, name: str) -> None:
    ok(person.patch("/me", {"time_zone": name}))


def found(person: Person, **params: Any) -> list[str]:
    items = ok(person.get("/discover", params=params))["items"]
    return [item["person"]["display_name"] for item in items]


def contact(person: Person, other: Person, kind: str = "learn_from", name: str = "SQL") -> Any:
    body = {"to": other.ids["public"], "skill_id": skill(name), "kind": kind}
    return person.post("/contacts", body)


def connect(person: Person, other: Person, kind: str = "learn_from", name: str = "SQL") -> str:
    """An agreed contact. Gives the path of the pair, and stores both membership ids."""
    made = ok(contact(person, other, kind, name))
    path = f"/spaces/{ok(other.post(f'/contacts/{made["id"]}/accept'))['space_id']}"
    for one in (person, other):
        one.ids[path] = ok(one.get(path))["my_membership_id"]
    return path


def as_guests(db: Session, *people: Person) -> None:
    """Put these accounts into one guest's private copy."""
    sandbox = uuid.uuid4()
    db.execute(
        text(
            "INSERT INTO sandboxes (id, scenario, variant, profile, last_used_at, expires_at)"
            " VALUES (:id, 'beginner', 0, '{}', '2029-12-31', '2030-01-01')"
        ),
        {"id": sandbox},
    )
    for person in people:
        db.execute(
            text("UPDATE users SET sandbox_id = :s, is_sample = true WHERE id = :id"),
            {"s": sandbox, "id": user_id(db, person)},
        )
    db.commit()


def make_new(db: Session, person: Person, now: Any) -> None:
    db.get_one(User, user_id(db, person)).created_at = now - timedelta(hours=23)
    db.commit()
