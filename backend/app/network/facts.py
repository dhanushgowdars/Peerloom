"""What people chose to show about themselves. The only place in this module that reads it.

The facts belong to app/about, which will offer this query as a function. Until then it is
written here as SQL, because a module must not import another module's tables.
"""

import uuid
from dataclasses import dataclass, field
from typing import Any

from sqlalchemy import String, Uuid, func, literal, select, text
from sqlalchemy.dialects.postgresql import ARRAY, JSONB
from sqlalchemy.orm import Session

_COLUMNS = {
    "user_id": Uuid,
    "languages": JSONB,
    "country_code": String,
    "city": String,
    "institution_id": Uuid,
    "institution": String,
    "department": String,
}

# A field that is not shown is empty from here on, exactly as if it had never been entered.
# Everything else in this module uses only this, so it cannot filter by, order by or return it.
shown = (
    text(
        "SELECT d.user_id,"
        " CASE WHEN d.show_languages THEN nullif(p.languages, '[]'::jsonb) END AS languages,"
        " CASE WHEN d.show_country THEN p.country_code END AS country_code,"
        " CASE WHEN d.show_city THEN p.city END AS city,"
        " CASE WHEN d.show_institution THEN p.institution_id END AS institution_id,"
        " CASE WHEN d.show_institution THEN"
        " (SELECT i.name FROM institutions i WHERE i.id = p.institution_id) END AS institution,"
        " CASE WHEN d.show_department THEN p.department END AS department"
        " FROM discovery_profiles d LEFT JOIN learner_profiles p ON p.user_id = d.user_id"
    )
    .columns(**_COLUMNS)
    .subquery("shown")
)


@dataclass(frozen=True)
class Facts:
    languages: dict[str, str] = field(default_factory=dict)  # Code to comfort
    country_code: str | None = None
    city: str | None = None
    institution_id: uuid.UUID | None = None
    institution: str | None = None
    department: str | None = None

    @property
    def has_place(self) -> bool:
        """A time zone says roughly where someone is, so it is used only with this."""
        return bool(self.country_code or self.city)


def _facts(row: Any) -> Facts:
    return Facts(
        {item["code"]: item["comfort"] for item in row.languages or []},
        row.country_code,
        row.city,
        row.institution_id,
        row.institution,
        row.department,
    )


def any_of(ids: set[uuid.UUID]) -> Any:
    """`column == any_of(ids)`. One value to send, where `in_` would send up to a thousand."""
    return func.any(literal(sorted(ids), ARRAY(Uuid)))


def read_shown(session: Session, ids: set[uuid.UUID]) -> dict[uuid.UUID, Facts]:
    rows = session.execute(select(shown).where(shown.c.user_id == any_of(ids)))
    return {row.user_id: _facts(row) for row in rows}


def my_languages(session: Session, user_id: uuid.UUID) -> dict[str, str]:
    """The person's own languages, for their own page only, whether or not they show them."""
    query = text("SELECT languages FROM learner_profiles WHERE user_id = :id")
    languages = session.scalar(query.columns(languages=JSONB), {"id": user_id})
    return {item["code"]: item["comfort"] for item in languages or []}
