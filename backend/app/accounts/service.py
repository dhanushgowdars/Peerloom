"""Users, sign-in, spaces, membership and invites."""

import uuid
from datetime import datetime, timedelta
from typing import Any

from sqlalchemy import Select, delete, func, or_, select, tuple_, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, aliased, joinedload

from app import clock, security
from app.accounts.models import NAME_HERE, Invite, KnownDevice, Membership, Space, User, UserSession
from app.errors import Problem, is_conflict_of, not_found
from app.events.service import record
from app.permissions import Role
from app.schemas import decode_cursor, encode_cursor

MAX_LIVE_INVITES = 20

type Account = User  # Lets other modules name the type without using the table


# --- Accounts ---------------------------------------------------------------------------


def register(
    session: Session, *, display_name: str, email: str, password: str, time_zone: str
) -> User:
    if password.casefold() == email.casefold():
        raise Problem(422, "weak_password", "Your password cannot be your email address")
    user = User(
        display_name=display_name,
        email=email,
        password_hash=security.hash_password(password),
        time_zone=time_zone,
        is_sample=False,
    )
    session.add(user)
    try:
        session.flush()
    except IntegrityError as error:
        if is_conflict_of(error, "uq_users_email_lower"):
            raise Problem(409, "email_taken", "An account already uses this email") from error
        raise
    record(session, "user.registered", actor_id=user.id, subject_id=user.id)
    return user


def check_sign_in(session: Session, *, email: str, password: str) -> User:
    user = session.scalar(select(User).where(func.lower(User.email) == email.lower()))
    checked = user.password_hash if user else None
    refused = Problem(401, "sign_in_failed", "The email or password is not correct")
    if not security.verify_password(checked, password) or not user:
        raise refused
    # Checking takes a moment. If the password was changed meanwhile, the old one must not work.
    # A suspended account gets the same answer, so nobody learns that it is suspended.
    query = select(User.password_hash).where(User.id == user.id, User.suspended_at.is_(None))
    if session.scalar(query.with_for_update(read=True)) != checked:
        raise refused
    return user


def find_demo_user(session: Session, role: Role) -> User:
    user = session.scalar(
        select(User)
        .join(Membership, Membership.user_id == User.id)
        .join(Space, Space.id == Membership.space_id)
        .where(User.is_sample, Space.is_sample, User.sandbox_id.is_(None))
        .where(Membership.role == role, Membership.status == "active")
        .order_by(User.email)
        .limit(1)
    )
    if user is None:
        raise Problem(503, "sample_not_loaded", "The sample space has not been loaded")
    return user


def start_session(session: Session, user: User, days: int) -> str:
    # Ended sessions have no further use, so each sign-in clears this person's old ones.
    session.execute(
        delete(UserSession)
        .where(UserSession.user_id == user.id)
        .where(or_(UserSession.revoked_at.is_not(None), UserSession.expires_at <= func.now()))
    )
    token = security.new_session_token()
    session.add(
        UserSession(
            user_id=user.id,
            token_hash=security.hash_token(token),
            expires_at=session.scalar(select(func.now() + timedelta(days=days))),
        )
    )
    session.flush()
    return token


def find_session_user(session: Session, token: str) -> User | None:
    return session.scalar(
        select(User)
        .join(UserSession, UserSession.user_id == User.id)
        .where(
            UserSession.token_hash == security.hash_token(token),
            UserSession.revoked_at.is_(None),
            UserSession.expires_at > func.now(),
            User.suspended_at.is_(None),
        )
    )


def end_session(session: Session, token: str) -> None:
    session.execute(
        update(UserSession)
        .where(UserSession.token_hash == security.hash_token(token))
        .where(UserSession.revoked_at.is_(None))
        .values(revoked_at=func.now())
    )


def end_all_sessions(session: Session, user: User) -> None:
    """Sign the person out everywhere, and forget the browsers they used."""
    session.execute(
        update(UserSession)
        .where(UserSession.user_id == user.id, UserSession.revoked_at.is_(None))
        .values(revoked_at=func.now())
    )
    session.execute(delete(KnownDevice).where(KnownDevice.user_id == user.id))


def reset_password(session: Session, email: str, password: str) -> None:
    """Set a new password and sign the person out everywhere."""
    user = session.scalar(select(User).where(func.lower(User.email) == email.lower()))
    if user is None or user.is_sample:
        raise not_found()
    user.password_hash = security.hash_password(password)
    session.flush()
    end_all_sessions(session, user)
    record(session, "user.password_reset", actor_id=user.id, subject_id=user.id)


def set_suspended(session: Session, email: str, suspended: bool) -> uuid.UUID:
    """Stop an account from being used, or allow it again. For the person who runs the service."""
    query = select(User).where(func.lower(User.email) == email.lower())
    user = session.scalar(query.with_for_update(key_share=True))
    if user is None or user.is_sample or user.sandbox_id:
        raise not_found()
    if suspended == (user.suspended_at is not None):
        return user.id
    # Read the time first, as in end_membership.
    now = session.scalar(select(func.now()))
    user.suspended_at = now if suspended else None
    session.flush()
    if suspended:
        end_all_sessions(session, user)
    name = "user.suspended" if suspended else "user.unsuspended"
    record(session, name, actor_id=None, subject_id=user.id)
    return user.id


def emails_of(session: Session, ids: set[uuid.UUID]) -> dict[uuid.UUID, str]:
    """For the person who runs the service. Never send these to another person."""
    rows = session.execute(select(User.id, User.email).where(User.id.in_(ids)))
    return {id_: email for id_, email in rows}


def is_temporary(session: Session, user_id: uuid.UUID) -> bool:
    """Whether everything about this person is deleted with a guest's copy or the sample."""
    user = session.get(User, user_id)
    return user is not None and (user.is_sample or user.sandbox_id is not None)


def lock_account(session: Session, user: User) -> None:
    """Wait for a change to this account, and stop if it has just been deleted."""
    query = select(User.id).where(User.id == user.id, User.deleted_at.is_(None))
    if session.scalar(query.with_for_update(key_share=True)) is None:
        raise Problem(401, "not_signed_in", "Sign in to continue")


def update_user(session: Session, user: User, changes: dict[str, Any]) -> None:
    _refuse_sample_user(user)
    if "display_name" in changes:
        lock_pairs(session, user.id)
    lock_account(session, user)
    if apply_changes(user, changes):
        record(session, "user.updated", actor_id=user.id, subject_id=user.id)
        if "display_name" in changes:
            rename_pairs(session, user)


def apply_changes(row: Any, changes: dict[str, Any]) -> bool:
    """Apply only what differs, and report whether anything did."""
    changed = {key: value for key, value in changes.items() if getattr(row, key) != value}
    for key, value in changed.items():
        setattr(row, key, value)
    return bool(changed)


# --- Spaces and membership --------------------------------------------------------------


def _refuse_sample_user(user: User) -> None:
    # Keeps every sample account inside the sample space, so that it can always be reset.
    if user.is_sample:
        raise Problem(403, "sample_account", "Sample accounts can only use the sample space")


def create_space(session: Session, user: User, *, name: str, time_zone: str) -> Membership:
    _refuse_sample_user(user)
    lock_account(session, user)
    space = Space(name=name, time_zone=time_zone, is_sample=False)
    membership = Membership(
        user=user, space=space, role="organiser", status="active", weekly_limit=3
    )
    session.add(membership)
    session.flush()
    record(session, "space.created", actor_id=user.id, subject_id=space.id, space_id=space.id)
    return membership


def list_my_memberships(session: Session, user_id: uuid.UUID) -> list[Membership]:
    return list(
        session.scalars(
            select(Membership)
            .join(Membership.space)
            .where(Membership.user_id == user_id, Membership.status == "active")
            .options(joinedload(Membership.space))
            .order_by(func.lower(Space.name), Space.id)
        )
    )


def find_membership(
    session: Session, user_id: uuid.UUID, space_id: uuid.UUID, *, lock: bool = False
) -> Membership:
    query = (
        select(Membership)
        .where(Membership.user_id == user_id, Membership.space_id == space_id)
        .where(Membership.status == "active")
        .options(joinedload(Membership.space), joinedload(Membership.user))
    )
    if lock:
        query = query.with_for_update(of=Membership, key_share=True)
    membership = session.scalar(query)
    if membership is None:
        raise not_found()
    return membership


def lock_members(
    session: Session, space_id: uuid.UUID, ids: set[uuid.UUID]
) -> dict[uuid.UUID, Membership]:
    """Lock the active members among these, in order, so that nobody can leave until we finish."""
    query = (
        select(Membership)
        .where(Membership.id.in_(ids), Membership.space_id == space_id)
        .where(Membership.status == "active")
        .order_by(Membership.id)
        .options(joinedload(Membership.space), joinedload(Membership.user))
        .with_for_update(of=Membership, key_share=True)
        .execution_options(populate_existing=True)
    )
    return {member.id: member for member in session.scalars(query)}


def names_of(session: Session, ids: set[uuid.UUID]) -> dict[uuid.UUID, tuple[str, str | None]]:
    """The names and portraits of current and former members."""
    query = select(Membership.id, NAME_HERE, User.portrait).join(Membership.user)
    rows = session.execute(query.where(Membership.id.in_(ids)))
    return {id_: (name, portrait) for id_, name, portrait in rows}


def lock_users(session: Session, ids: set[uuid.UUID]) -> None:
    """Make changes to these people's bookings happen in turn, across every space."""
    query = select(User.id).where(User.id.in_(ids)).order_by(User.id)
    session.execute(query.with_for_update(key_share=True)).all()


def reachable(viewer: User) -> Select[uuid.UUID, str]:
    """The id and time zone of every account that could ever be shown to this one.

    A guest's copy, the shared sample and real people never see each other.
    """
    query = select(User.id, User.time_zone).where(
        User.deleted_at.is_(None), User.suspended_at.is_(None)
    )
    if viewer.sandbox_id:
        return query.where(User.sandbox_id == viewer.sandbox_id)
    return query.where(User.sandbox_id.is_(None), User.is_sample == viewer.is_sample)


def lock_accounts(
    session: Session, ids: set[uuid.UUID], *, also_suspended: bool = False
) -> dict[uuid.UUID, User]:
    """Lock the accounts among these that exist, in order, and read them again."""
    query = (
        select(User)
        .where(User.id.in_(ids), User.deleted_at.is_(None))
        .order_by(User.id)
        .with_for_update(key_share=True)
        .execution_options(populate_existing=True)
    )
    if not also_suspended:
        query = query.where(User.suspended_at.is_(None))
    return {user.id: user for user in session.scalars(query)}


# --- Pairs ------------------------------------------------------------------------------


def _pair_name(names: list[str]) -> str:
    return " and ".join(sorted(names, key=str.lower))


def create_pair(
    session: Session, mine: tuple[User, str], theirs: tuple[User, str]
) -> tuple[Membership, Membership]:
    """A private space for two people, who are both locked. Nobody organises it.

    Each comes with the name that they chose for discovery. The other sees no other name.
    """
    me, other = mine[0], theirs[0]
    space = Space(
        name=_pair_name([mine[1], theirs[1]]),
        time_zone=me.time_zone if me.time_zone == other.time_zone else "UTC",
        kind="pair",
        sandbox_id=me.sandbox_id,
        # The history of a guest's copy has to be deleted with it. See the trigger on events.
        is_sample=me.sandbox_id is not None,
        created_at=clock.now(),  # Compared with when a public profile was made
    )
    first, second = (
        Membership(
            user=user,
            space=space,
            role="member",
            status="active",
            weekly_limit=3,
            shown_name=name,
        )
        for user, name in (mine, theirs)
    )
    session.add_all([first, second])
    session.flush()
    record(session, "space.created", actor_id=me.id, subject_id=space.id, space_id=space.id)
    return first, second


def list_pairs(
    session: Session, user_id: uuid.UUID, *, also_left: bool = False
) -> list[tuple[Membership, Membership]]:
    """My membership and the other person's in each of my pairs, with the newest first."""
    other = aliased(Membership)
    query = (
        select(Membership, other)
        .join(Membership.space)
        .join(other, (other.space_id == Space.id) & (other.id != Membership.id))
        .where(Membership.user_id == user_id, Space.kind == "pair")
        .options(joinedload(Membership.space), joinedload(other.user))
        .order_by(Space.created_at.desc(), Space.id)
    )
    if not also_left:
        query = query.where(Membership.status == "active")
    return [(mine, theirs) for mine, theirs in session.execute(query)]


def count_pairs(session: Session, user_id: uuid.UUID) -> int:
    """Pairs in which both people still are."""
    return sum(theirs.status == "active" for _, theirs in list_pairs(session, user_id))


def lock_pairs(session: Session, user_id: uuid.UUID) -> None:
    """Before the account, as when someone leaves or blocks."""
    query = select(Membership.space_id).join(Membership.space)
    query = query.where(Membership.user_id == user_id, Membership.status == "active")
    for id_ in session.scalars(query.where(Space.kind == "pair").order_by(Space.id)).all():
        lock_space(session, id_)


def show_name(session: Session, user: User, name: str, *, since: datetime) -> None:
    """Follow a new public name in the pairs that were made with this public profile.

    A pair from before `since` keeps its name. Otherwise the partner would learn who is behind a
    profile that was made later. A pair that has ended keeps its name too.
    """
    changed = False
    for mine, theirs in list_pairs(session, user.id):
        if theirs.status == "active" and mine.space.created_at >= since:
            changed |= apply_changes(mine, {"shown_name": name})
    if changed:
        rename_pairs(session, user)


def forget_names(session: Session, user: User) -> None:
    """When the account is deleted. "Former member" is then shown everywhere."""
    session.execute(update(Membership).where(Membership.user_id == user.id).values(shown_name=None))


def rename_pairs(session: Session, user: User) -> None:
    """A pair is named after its two people, so it follows their names, also after deletion."""
    session.flush()
    for mine, _ in sorted(
        list_pairs(session, user.id, also_left=True), key=lambda pair: pair[0].space_id
    ):
        # Only while locked, because the other person may be changing their name too
        lock_space(session, mine.space_id)
        people = session.execute(
            select(NAME_HERE, Membership.status)
            .join(Membership.user)
            .where(Membership.space_id == mine.space_id)
        ).all()
        if any(status == "active" for _, status in people):  # Otherwise it is already closed.
            name = _pair_name([name for name, _ in people])
            session.execute(update(Space).where(Space.id == mine.space_id).values(name=name))


def find_membership_id(
    session: Session, user_id: uuid.UUID, space_id: uuid.UUID
) -> uuid.UUID | None:
    """Of a present or former member."""
    query = select(Membership.id).where(
        Membership.user_id == user_id, Membership.space_id == space_id
    )
    return session.scalar(query)


def find_person(session: Session, me: Membership, membership_id: uuid.UUID) -> Membership:
    """Someone who is, or was, in the same space. For blocking and reporting them."""
    person = session.scalar(
        select(Membership)
        .join(Membership.user)
        .where(Membership.id == membership_id, Membership.space_id == me.space_id)
        .where(User.deleted_at.is_(None))
        .options(joinedload(Membership.user))
    )
    if person is None:
        raise not_found()
    return person


def update_space(session: Session, actor: Membership, changes: dict[str, Any]) -> None:
    if apply_changes(actor.space, changes):
        record(
            session,
            "space.updated",
            actor_id=actor.user_id,
            subject_id=actor.space_id,
            space_id=actor.space_id,
        )


def update_membership(session: Session, actor: Membership, changes: dict[str, Any]) -> None:
    if apply_changes(actor, changes):
        record(
            session,
            "member.updated",
            actor_id=actor.user_id,
            subject_id=actor.id,
            space_id=actor.space_id,
        )


def list_members(
    session: Session, space_id: uuid.UUID, limit: int, cursor: str | None
) -> tuple[list[Membership], str | None]:
    name = func.lower(NAME_HERE)
    query = (
        select(Membership, name)
        .join(Membership.user)
        .where(Membership.space_id == space_id, Membership.status == "active")
        .options(joinedload(Membership.user))
        .order_by(name, Membership.id)
        .limit(limit + 1)
    )
    if cursor:
        query = query.where(tuple_(name, Membership.id) > tuple_(*decode_cursor(cursor)))
    rows = session.execute(query).all()
    more = encode_cursor(rows[limit - 1][1], rows[limit - 1][0].id) if len(rows) > limit else None
    return [row[0] for row in rows[:limit]], more


def active_members(
    session: Session, space_id: uuid.UUID
) -> list[tuple[uuid.UUID, str, str | None, int]]:
    """The id, name, portrait and weekly limit of everyone in a space."""
    return [
        (row.id, row.name, row.portrait, row.weekly_limit)
        for row in session.execute(
            select(Membership.id, NAME_HERE.label("name"), User.portrait, Membership.weekly_limit)
            .join(Membership.user)
            .where(Membership.space_id == space_id, Membership.status == "active")
        )
    ]


def get_member(session: Session, space_id: uuid.UUID, membership_id: uuid.UUID) -> Membership:
    member = session.scalar(
        select(Membership)
        .where(Membership.id == membership_id, Membership.space_id == space_id)
        .where(Membership.status == "active")
        .options(joinedload(Membership.user))
        .execution_options(populate_existing=True)
    )
    if member is None:
        raise not_found()
    return member


def lock_space(session: Session, space_id: uuid.UUID) -> None:
    """Make changes to one space's membership happen one at a time."""
    session.execute(select(Space.id).where(Space.id == space_id).with_for_update(key_share=True))


def _lock_for_change(
    session: Session, actor: Membership, membership_id: uuid.UUID
) -> tuple[Membership, Membership]:
    """Lock the space, then read both people again, because either may have just changed."""
    lock_space(session, actor.space_id)
    return (
        get_member(session, actor.space_id, actor.id),
        get_member(session, actor.space_id, membership_id),
    )


def only_organiser_of(session: Session, user: User) -> list[Space]:
    """Spaces where other people depend on this person as their only organiser."""
    m, other = Membership, aliased(Membership)
    others = (
        select(other.id)
        .where(other.space_id == m.space_id, other.id != m.id, other.status == "active")
        .correlate(m)
    )
    query = (
        select(Space)
        .join(m, m.space_id == Space.id)
        .where(m.user_id == user.id, m.status == "active", m.role == "organiser")
        .where(others.exists(), ~others.where(other.role == "organiser").exists())
        .order_by(func.lower(Space.name), Space.id)
    )
    return list(session.scalars(query))


def is_alone(session: Session, me: Membership) -> bool:
    query = select(Membership.id).where(
        Membership.space_id == me.space_id, Membership.id != me.id, Membership.status == "active"
    )
    return session.scalar(query.limit(1)) is None


def _keep_an_organiser(session: Session, target: Membership) -> None:
    others = session.scalar(
        select(func.count())
        .select_from(Membership)
        .where(Membership.space_id == target.space_id, Membership.id != target.id)
        .where(Membership.role == "organiser", Membership.status == "active")
    )
    if target.role == "organiser" and not others:
        raise Problem(409, "last_organiser", "A space needs at least one organiser")


def _forbidden() -> Problem:
    return Problem(403, "not_allowed", "Only an organiser can do this")


def change_role(
    session: Session, actor: Membership, membership_id: uuid.UUID, role: Role
) -> Membership:
    actor, target = _lock_for_change(session, actor, membership_id)
    if actor.role != "organiser":
        raise _forbidden()
    if target.role != role:
        _keep_an_organiser(session, target)
        target.role = role
        record(
            session,
            "member.role_changed",
            actor_id=actor.user_id,
            subject_id=target.id,
            space_id=target.space_id,
        )
    return target


def _check_leaving(session: Session, actor: Membership, target: Membership) -> bool:
    """Whether they are leaving by themselves. Refuses anything that is not allowed."""
    leaving = actor.id == target.id
    if not leaving and actor.role != "organiser":
        raise _forbidden()
    _keep_an_organiser(session, target)
    return leaving


def find_leaver(session: Session, actor: Membership, membership_id: uuid.UUID) -> Membership:
    """The person whose membership would end, if that is allowed. Nothing changes."""
    target = get_member(session, actor.space_id, membership_id)
    _check_leaving(session, actor, target)
    return target


def end_membership(
    session: Session, actor: Membership, membership_id: uuid.UUID, *, may_close: bool = False
) -> Membership:
    """Leave a space, or remove someone else from it.

    With `may_close`, the last person can go too. Nobody could open the space again, so it is
    closed: its name is erased and its invites stop working.
    """
    space = actor.space
    actor, target = _lock_for_change(session, actor, membership_id)
    # The last person can always leave a pair, because nobody can join it again.
    may_close = may_close or space.kind == "pair"
    closing = may_close and actor.id == target.id and is_alone(session, target)
    leaving = closing or _check_leaving(session, actor, target)
    # Read the time first. A query would save the row half changed, which the database refuses.
    now = session.scalar(select(func.now()))
    target.status, target.ended_at = "left" if leaving else "removed", now
    record(
        session,
        "member.left" if leaving else "member.removed",
        actor_id=actor.user_id,
        subject_id=target.id,
        space_id=target.space_id,
    )
    if closing:
        session.execute(
            update(Invite)
            .where(Invite.space_id == target.space_id, Invite.revoked_at.is_(None))
            .values(revoked_at=now)
        )
        session.execute(
            update(Space).where(Space.id == target.space_id).values(name="Closed space")
        )
        record(
            session,
            "space.closed",
            actor_id=actor.user_id,
            subject_id=target.space_id,
            space_id=target.space_id,
        )
    # From here until the end, nobody can book, ask or answer this person.
    session.flush()
    return target


# --- Invites ----------------------------------------------------------------------------


def _live_invites(space_id: uuid.UUID) -> Any:
    return (
        select(Invite)
        .where(Invite.space_id == space_id, Invite.revoked_at.is_(None))
        .where(Invite.expires_at > func.now(), Invite.use_count < Invite.max_uses)
        .order_by(Invite.created_at.desc(), Invite.id)
    )


def list_invites(session: Session, space_id: uuid.UUID) -> list[Invite]:
    return list(session.scalars(_live_invites(space_id)))


def create_invite(
    session: Session, actor: Membership, *, valid_days: int, max_uses: int
) -> tuple[Invite, str]:
    lock_space(session, actor.space_id)
    if len(list_invites(session, actor.space_id)) >= MAX_LIVE_INVITES:
        raise Problem(409, "too_many_invites", "Cancel an invite before creating another")
    code = security.new_invite_code()
    invite = Invite(
        space_id=actor.space_id,
        created_by=actor.user_id,
        code_hash=security.hash_token(security.normalise_invite_code(code)),
        expires_at=session.scalar(select(func.now() + timedelta(days=valid_days))),
        max_uses=max_uses,
        use_count=0,
    )
    session.add(invite)
    session.flush()
    record(
        session,
        "invite.created",
        actor_id=actor.user_id,
        subject_id=invite.id,
        space_id=actor.space_id,
    )
    return invite, code


def cancel_invite(session: Session, actor: Membership, invite_id: uuid.UUID) -> None:
    cancelled = session.scalar(
        update(Invite)
        .where(Invite.id == invite_id, Invite.space_id == actor.space_id)
        .where(Invite.revoked_at.is_(None))
        .values(revoked_at=func.now())
        .returning(Invite.id)
    )
    if cancelled is None:
        raise not_found()
    record(
        session,
        "invite.cancelled",
        actor_id=actor.user_id,
        subject_id=invite_id,
        space_id=actor.space_id,
    )


def accept_invite(session: Session, user: User, code: str) -> Membership:
    _refuse_sample_user(user)
    # One answer for every kind of bad code, so that guessing teaches nothing.
    refused = Problem(404, "invite_not_valid", "This invite code is not valid")
    code_hash = security.hash_token(security.normalise_invite_code(code))
    invite = session.scalar(select(Invite).where(Invite.code_hash == code_hash))
    if invite is None:
        raise refused
    lock_space(session, invite.space_id)
    lock_account(session, user)
    if session.get_one(Space, invite.space_id).sandbox_id != user.sandbox_id:
        raise refused  # A guest's copy is closed to everyone else.

    membership = session.scalar(
        select(Membership)
        .where(Membership.user_id == user.id, Membership.space_id == invite.space_id)
        .options(joinedload(Membership.space))
        .execution_options(populate_existing=True)
    )
    if membership is not None and membership.status == "active":
        return membership
    # A removed person needs an invite made after the removal.
    if (
        membership is not None
        and membership.status == "removed"
        and (membership.ended_at is None or invite.created_at <= membership.ended_at)
    ):
        raise refused

    used = session.scalar(
        update(Invite)
        .where(Invite.id == invite.id, Invite.revoked_at.is_(None))
        .where(Invite.expires_at > func.now(), Invite.use_count < Invite.max_uses)
        .values(use_count=Invite.use_count + 1)
        .returning(Invite.id)
    )
    if used is None:
        raise refused

    if membership is None:
        space = session.get_one(Space, invite.space_id)
        membership = Membership(
            user=user, space=space, role="member", status="active", weekly_limit=3
        )
        session.add(membership)
    else:
        membership.status, membership.role, membership.ended_at = "active", "member", None
    session.flush()
    record(
        session,
        "member.joined",
        actor_id=user.id,
        subject_id=membership.id,
        space_id=invite.space_id,
    )
    return membership


# --- For app/about ----------------------------------------------------------------------


def set_portrait(user: User, portrait: str | None) -> bool:
    """Store the drawing that someone chose, and say whether it changed.

    The caller has locked the account, and records the change.
    """
    return bool(apply_changes(user, {"portrait": portrait}))
