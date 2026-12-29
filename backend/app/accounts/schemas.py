import uuid
from datetime import datetime
from typing import Annotated, Literal

from pydantic import AfterValidator, Field, StringConstraints

from app.permissions import Role
from app.schemas import Input, Name, Output, TimeZone


def _email(value: str) -> str:
    if any(ord(c) < 33 for c in value):
        raise ValueError("Enter a valid email address")
    return value.lower()


Email = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True, max_length=254, pattern=r"^[^@\s]+@[^@\s.]+(\.[^@\s.]+)+$"
    ),
    AfterValidator(_email),
]
Password = Annotated[str, StringConstraints(min_length=10, max_length=128)]


class RegisterIn(Input):
    display_name: Name
    email: Email
    password: Password
    time_zone: TimeZone = "UTC"


class SignInIn(Input):
    email: Email
    password: Annotated[str, StringConstraints(min_length=1, max_length=128)]


Current = Annotated[
    str,
    StringConstraints(min_length=1, max_length=128),
    Field(description="Proves that you own the account, and not only this browser"),
]


class PasswordIn(Input):
    current_password: Current
    new_password: Password


class EmailIn(Input):
    current_password: Current
    email: Email


class DeleteAccountIn(Input):
    current_password: Current


class DemoIn(Input):
    role: Role = "member"


class UserOut(Output):
    id: uuid.UUID
    display_name: str
    email: str
    time_zone: str
    is_sample: bool
    portrait: str | None = Field(description="A drawing you chose. Null means initials.")


class SignedInOut(Output):
    user: UserOut
    csrf_token: str = Field(description="Send this in the X-CSRF-Token header with every change")


class GuestOut(Output):
    scenario: str
    space_id: uuid.UUID
    expires_at: datetime


class MeOut(SignedInOut):
    guest: GuestOut | None = Field(description="Only for guests, who have a private copy")


class UserPatch(Input):
    display_name: Name | None = None
    time_zone: TimeZone | None = None


class SpaceIn(Input):
    name: Name
    time_zone: TimeZone = "UTC"


class SpacePatch(Input):
    name: Name | None = None
    time_zone: TimeZone | None = None


class SpaceOut(Output):
    id: uuid.UUID
    name: str
    time_zone: str
    is_sample: bool
    kind: Literal["group", "pair"] = Field(description="A pair is private to two people")
    my_role: Role
    my_membership_id: uuid.UUID


class SpacesOut(Output):
    items: list[SpaceOut]


Preference = Literal["mentor", "together", "exchange"]


class MembershipOut(Output):
    id: uuid.UUID
    role: Role
    weekly_limit: int
    preferred_relationship: Preference | None


class MembershipPatch(Input):
    """What is left out stays as it is."""

    weekly_limit: Annotated[int, Field(ge=1, le=20)] = 1
    preferred_relationship: Preference | None = Field(
        None, description="The kind of partner to suggest first. Null for all kinds."
    )


class MemberOut(Output):
    id: uuid.UUID = Field(description="Identifies this person inside this space only")
    display_name: str
    portrait: str | None
    role: Role


class RoleIn(Input):
    role: Role


class InviteIn(Input):
    valid_days: Annotated[int, Field(ge=1, le=90)] = 14
    max_uses: Annotated[int, Field(ge=1, le=500)] = 100


class InviteOut(Output):
    id: uuid.UUID
    expires_at: datetime
    max_uses: int
    use_count: int


class InvitesOut(Output):
    items: list[InviteOut]


class NewInviteOut(InviteOut):
    code: str = Field(description="Shown once. Only a hash is stored.")


class AcceptIn(Input):
    code: Annotated[str, StringConstraints(min_length=1, max_length=40)]


class Health(Output):
    status: Literal["ok"] = "ok"


class SpaceRef(Output):
    id: uuid.UUID
    name: str


class LeavingOut(Output):
    sessions_cancelled: int
    seats_given_up: int = Field(description="In sessions that go ahead with other learners")
    people_affected: int
    requests_closed: int


class DeletionOut(LeavingOut):
    """What deleting your account would do, added up over every space."""

    needs_organiser: list[SpaceRef] = Field(
        description="Spaces that need another organiser first. Deletion is refused until then."
    )
    spaces_left: list[SpaceRef]
    spaces_closed: list[SpaceRef] = Field(description="Nobody else is in these")
