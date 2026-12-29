"""Input types shared by every module."""

import base64
import binascii
import json
import unicodedata
import uuid
from typing import Annotated
from zoneinfo import available_timezones

from fastapi import Query
from pydantic import AfterValidator, BaseModel, ConfigDict, Field, StringConstraints

from app.errors import Problem

_ZONES = available_timezones()


def _clean(value: str) -> str:
    """Refuse characters that are invisible or that PostgreSQL cannot store."""
    value = unicodedata.normalize("NFC", value)
    if any(unicodedata.category(c) in {"Cc", "Cs"} for c in value):
        raise ValueError("Control characters are not allowed")
    return value


def _zone(value: str) -> str:
    if value not in _ZONES:
        raise ValueError("Use a time zone name such as Asia/Kolkata")
    return value


Name = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=1, max_length=80),
    AfterValidator(_clean),
]
Text = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=1, max_length=280),
    AfterValidator(_clean),
]
TimeZone = Annotated[str, AfterValidator(_zone)]


class Input(BaseModel):
    """A request body. Unknown fields are refused, so that mistakes are not ignored."""

    model_config = ConfigDict(extra="forbid")


class Output(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class FieldError(Output):
    field: str
    message: str


class ProblemOut(Output):
    """Every refusal has this form (RFC 9457). Decide by `code`, and show `title`."""

    type: str = "about:blank"
    title: str = Field(description="A sentence that can be shown to the person")
    status: int
    code: str = Field(description="Stable. The API contract lists every one.")
    errors: list[FieldError] | None = Field(None, description="Only for `invalid_input`")


class PersonRef(Output):
    id: uuid.UUID
    display_name: str
    portrait: str | None = Field(None, description="A drawing they chose. Null means initials.")


class SkillRef(Output):
    id: uuid.UUID
    name: str


class Page[T](BaseModel):
    items: list[T]
    next_cursor: str | None = None


Limit = Annotated[int, Query(ge=1, le=100)]
Cursor = Annotated[str | None, Query(max_length=600)]


def encode_cursor(name: str, id_: uuid.UUID) -> str:
    return base64.urlsafe_b64encode(json.dumps([name, str(id_)]).encode()).decode()


def decode_cursor(cursor: str) -> tuple[str, uuid.UUID]:
    try:
        name, id_ = json.loads(base64.urlsafe_b64decode(cursor.encode()))
        return _clean(str(name)), uuid.UUID(id_)
    except (binascii.Error, ValueError, TypeError, AttributeError) as error:
        raise Problem(422, "invalid_cursor", "This cursor is not valid") from error
