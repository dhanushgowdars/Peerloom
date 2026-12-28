"""Makes it safe to repeat a request, for example after a lost connection."""

import hashlib
import json
import uuid
from collections.abc import Callable
from datetime import timedelta
from typing import Annotated, Any

from fastapi import Header, Request
from pydantic import BaseModel
from sqlalchemy import (
    ForeignKey,
    Index,
    LargeBinary,
    String,
    UniqueConstraint,
    delete,
    select,
    update,
)
from sqlalchemy.dialects.postgresql import JSONB, insert
from sqlalchemy.orm import Mapped, Session, mapped_column

from app import clock
from app.accounts.models import Membership
from app.db import Base, HasId
from app.errors import Problem

KEPT_FOR = timedelta(hours=24)

IdempotencyKey = Annotated[
    str,
    Header(
        min_length=8,
        max_length=100,
        pattern=r"^[\x21-\x7e]+$",
        description="A new random value for each action. Send the same one again to repeat it "
        "safely. It is remembered for 24 hours.",
    ),
]


class IdempotentResult(HasId, Base):
    """The answer that was first given to one person for one key."""

    __tablename__ = "idempotency_keys"
    __table_args__ = (UniqueConstraint("user_id", "key"), Index(None, "created_at"))

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    space_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("spaces.id", ondelete="CASCADE"))
    key: Mapped[str] = mapped_column(String)
    request_hash: Mapped[bytes] = mapped_column(LargeBinary)
    # Empty only inside the transaction that is doing the work.
    response: Mapped[dict[str, Any] | None] = mapped_column(JSONB)


def once[Out: BaseModel](
    session: Session,
    request: Request,
    me: Membership,
    key: str,
    body: BaseModel | None,
    work: Callable[[], Out],
) -> Out:
    """Do the work, or return what it returned the first time.

    The key is saved in the same transaction as the work. A second request with the same key
    waits for the first. If the first fails, nothing is saved, and the second does the work.
    """
    r = IdempotentResult
    old = (
        select(r.id)
        .where(r.created_at < clock.now() - KEPT_FOR)
        .limit(100)
        .with_for_update(skip_locked=True)
    )
    session.execute(delete(r).where(r.id.in_(old)))
    content = body.model_dump_json() if body else ""
    fingerprint = hashlib.sha256(
        "\0".join((request.method, request.url.path, content)).encode()
    ).digest()
    new_id = session.scalar(
        insert(r)
        .values(
            id=uuid.uuid4(),
            created_at=clock.now(),
            user_id=me.user_id,
            space_id=me.space_id,
            key=key,
            request_hash=fingerprint,
        )
        .on_conflict_do_nothing(index_elements=["user_id", "key"])
        .returning(r.id)
    )
    if new_id is None:
        first = session.scalars(
            select(r).where(r.user_id == me.user_id, r.key == key)
        ).one_or_none()
        if first is None or first.response is None:
            raise Problem(409, "try_again", "Someone else was changing this. Try again.")
        if first.request_hash != fingerprint:
            raise Problem(422, "key_reused", "This Idempotency-Key was used for something else")
        model: type[Out] = request.scope["route"].response_model
        return model.model_validate(first.response)
    result = work()
    session.execute(
        update(r).where(r.id == new_id).values(response=json.loads(result.model_dump_json()))
    )
    return result


def forget(session: Session, me: Membership) -> None:
    """Delete one person's remembered answers in one space."""
    r = IdempotentResult
    session.execute(delete(r).where(r.user_id == me.user_id, r.space_id == me.space_id))
