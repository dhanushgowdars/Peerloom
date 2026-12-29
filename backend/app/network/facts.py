"""What people chose to show about themselves. The only place in this module that reads it."""

import uuid
from dataclasses import dataclass, field
from typing import Any

from sqlalchemy import Uuid, case, func, literal, select
from sqlalchemy.dialects.postgresql import ARRAY, JSONB
from sqlalchemy.orm import Session

from app.about import service as about
from app.network.models import DiscoveryProfile as Profile

_entered = about.profile_columns()
_NONE: Any = literal([], JSONB)

# A field that is not shown is empty from here on, exactly as if it had never been entered.
# Everything else in this module uses only this, so it cannot filter by, order by or return it.
shown = (
    select(
        Profile.user_id,
        case((Profile.show_languages, func.nullif(_entered.c.languages, _NONE, type_=JSONB))).label(
            "languages"
        ),
        case((Profile.show_country, _entered.c.country_code)).label("country_code"),
        case((Profile.show_city, _entered.c.city)).label("city"),
        case((Profile.show_institution, _entered.c.institution_id)).label("institution_id"),
        case((Profile.show_institution, _entered.c.institution)).label("institution"),
        case((Profile.show_department, _entered.c.department)).label("department"),
    )
    .outerjoin(_entered, _entered.c.user_id == Profile.user_id)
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
    return about.languages_of(session, user_id)
