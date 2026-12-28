"""Criterion 1.6: PostgreSQL itself refuses rows that break a rule.

These go around the API on purpose. The API has friendlier checks of its own.
"""

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from sqlalchemy import delete, text, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models import (
    Availability,
    Event,
    Goal,
    Invite,
    Membership,
    MemberSkill,
    Recommendation,
    Skill,
    SkillLink,
    Space,
    User,
    UserSession,
)
from seeds.skills import skill_id

SOON = datetime.now(UTC) + timedelta(days=1)
GIT, SQL, CSS = skill_id("Git"), skill_id("SQL"), skill_id("CSS")


class Rows:
    def __init__(self, db: Session) -> None:
        self.db = db
        self.user = User(display_name="A", email="a@example.com", time_zone="UTC")
        self.space = Space(name="S", time_zone="UTC")
        db.add_all([self.user, self.space])
        db.flush()
        self.me = Membership(user_id=self.user.id, space_id=self.space.id, weekly_limit=3)
        db.add(self.me)
        db.flush()

    def user_(self, **v: Any) -> User:
        return User(**{"display_name": "B", "email": "b@example.com", "time_zone": "UTC", **v})

    def membership(self, **v: Any) -> Membership:
        return Membership(**{"space_id": self.space.id, "weekly_limit": 3, **v})

    def invite(self, **v: Any) -> Invite:
        base = {"space_id": self.space.id, "created_by": self.user.id, "expires_at": SOON}
        return Invite(**{**base, "code_hash": b"x", "max_uses": 2, "use_count": 0, **v})

    def mine(self, **v: Any) -> MemberSkill:
        base = {"membership_id": self.me.id, "skill_id": GIT, "direction": "teach", "level": 2}
        return MemberSkill(**{**base, **v})

    def free(self, start: int, end: int, weekday: int = 0) -> Availability:
        return Availability(
            membership_id=self.me.id,
            weekday=weekday,
            start_minute=start,
            end_minute=end,
            time_zone="UTC",
        )


@pytest.fixture
def rows(db: Session) -> Rows:
    return Rows(db)


def refused(db: Session, *new: Any) -> str:
    """Save the rows, expect a refusal, and return the rule that refused them."""
    db.add_all(new)
    with pytest.raises(IntegrityError) as caught:
        db.flush()
    db.rollback()
    return str(caught.value.orig.diag.constraint_name)  # type: ignore[union-attr]


def test_email_is_unique_whatever_its_case(db: Session, rows: Rows) -> None:
    assert refused(db, rows.user_(email="A@Example.COM")) == "uq_users_email_lower"


def test_session_tokens_are_unique(db: Session, rows: Rows) -> None:
    def session() -> UserSession:
        return UserSession(user_id=rows.user.id, token_hash=b"t", expires_at=SOON)

    assert refused(db, session(), session()) == "uq_user_sessions_token_hash"


def test_one_membership_for_each_user_and_space(db: Session, rows: Rows) -> None:
    again = rows.membership(user_id=rows.user.id)
    assert refused(db, again) == "uq_memberships_user_id_space_id"


@pytest.mark.parametrize(
    ("values", "rule"),
    [
        ({"role": "teacher"}, "role"),
        ({"status": "asleep", "ended_at": SOON}, "status"),
        ({"status": "left"}, "ended"),
        ({"ended_at": SOON}, "ended"),
        ({"weekly_limit": 0}, "weekly_limit"),
        ({"weekly_limit": 21}, "weekly_limit"),
    ],
)
def test_membership_values(db: Session, rows: Rows, values: dict[str, Any], rule: str) -> None:
    other = rows.user_()
    db.add(other)
    db.flush()
    membership = rows.membership(user_id=other.id, **values)
    assert refused(db, membership) == f"ck_memberships_{rule}"


def test_an_invite_cannot_pass_its_limit(db: Session, rows: Rows) -> None:
    db.add(rows.invite(use_count=2))
    db.flush()
    with pytest.raises(IntegrityError, match="ck_invites_use_count"):
        db.execute(update(Invite).values(use_count=Invite.use_count + 1))


def test_invite_values(db: Session, rows: Rows) -> None:
    assert refused(db, rows.invite(max_uses=0)) == "ck_invites_max_uses"


def test_invite_codes_are_unique(db: Session, rows: Rows) -> None:
    assert refused(db, rows.invite(), rows.invite()) == "uq_invites_code_hash"


def test_skill_names_are_unique_in_the_shared_list(db: Session, rows: Rows) -> None:
    assert refused(db, Skill(name="git", area="X")) == "uq_skills_space_name"


def test_skill_names_are_unique_in_a_space_but_not_between_spaces(db: Session, rows: Rows) -> None:
    other = Space(name="T", time_zone="UTC")
    db.add(other)
    db.flush()
    db.add_all([Skill(space_id=s, name="Welding", area="X") for s in (rows.space.id, other.id)])
    db.flush()
    again = Skill(space_id=other.id, name="WELDING", area="X")
    assert refused(db, again) == "uq_skills_space_name"


def link(a: uuid.UUID, b: uuid.UUID, kind: str = "related") -> SkillLink:
    return SkillLink(skill_a_id=a, skill_b_id=b, kind=kind)


def test_a_skill_cannot_link_to_itself(db: Session, rows: Rows) -> None:
    assert refused(db, link(GIT, GIT)) == "ck_skill_links_not_itself"


def test_a_pair_is_linked_once_in_either_order(db: Session, rows: Rows) -> None:
    assert refused(db, link(GIT, SQL), link(GIT, SQL)) == "uq_skill_links_pair"
    assert refused(db, link(GIT, SQL), link(SQL, GIT)) == "uq_skill_links_pair"


def test_link_kind(db: Session, rows: Rows) -> None:
    assert refused(db, link(GIT, SQL, "opposite")) == "ck_skill_links_kind"


def test_one_row_for_each_member_skill_and_direction(db: Session, rows: Rows) -> None:
    db.add(rows.mine(direction="learn", level=0, target_level=1))  # The other direction is fine.
    name = "uq_member_skills_membership_id_skill_id_direction"
    assert refused(db, rows.mine(), rows.mine()) == name


@pytest.mark.parametrize(
    ("direction", "level", "target"),
    [
        ("learn", 1, 1),
        ("learn", 2, 1),
        ("learn", 1, None),
        ("learn", 1, 4),
        ("learn", 3, 4),
        ("learn", -1, 1),
        ("teach", 0, None),
        ("teach", 4, None),
        ("teach", 2, 3),
    ],
)
def test_levels(db: Session, rows: Rows, direction: str, level: int, target: int | None) -> None:
    row = rows.mine(direction=direction, level=level, target_level=target)
    assert refused(db, row) == "ck_member_skills_levels"


def test_direction(db: Session, rows: Rows) -> None:
    assert refused(db, rows.mine(direction="watch")).startswith("ck_member_skills_")


def test_goal_status(db: Session, rows: Rows) -> None:
    goal = Goal(membership_id=rows.me.id, skill_id=GIT, text="x", status="failed")
    assert refused(db, goal) == "ck_goals_status"


@pytest.mark.parametrize(("start", "end"), [(600, 600), (600, 540), (-1, 60), (1400, 1441)])
def test_free_time_ends_after_it_starts(db: Session, rows: Rows, start: int, end: int) -> None:
    # An impossible range can also be refused earlier, while the overlap rule reads it.
    db.add(rows.free(start, end))
    with pytest.raises(Exception, match=r"ck_availability_minutes|range lower bound"):
        db.flush()


def test_weekday(db: Session, rows: Rows) -> None:
    assert refused(db, rows.free(0, 60, weekday=7)) == "ck_availability_weekday"


@pytest.mark.parametrize(("start", "end"), [(600, 660), (630, 640), (540, 601), (659, 700)])
def test_free_time_cannot_overlap(db: Session, rows: Rows, start: int, end: int) -> None:
    assert refused(db, rows.free(600, 660), rows.free(start, end)) == "ex_availability_no_overlap"


def test_free_time_can_touch_or_repeat_on_another_day(db: Session, rows: Rows) -> None:
    db.add_all([rows.free(600, 660), rows.free(660, 720), rows.free(600, 660, weekday=1)])
    db.flush()


@pytest.fixture
def event(db: Session, rows: Rows) -> Event:
    event = Event(space_id=rows.space.id, actor_id=rows.user.id, type="x", subject_id=GIT)
    db.add(event)
    db.flush()
    return event


@pytest.mark.parametrize("attack", ["UPDATE events SET type = 'y'", "DELETE FROM events"])
def test_events_are_append_only(db: Session, event: Event, attack: str) -> None:
    with pytest.raises(IntegrityError, match="append-only"):
        db.execute(text(attack))


def test_a_space_or_user_with_history_cannot_be_deleted(db: Session, event: Event) -> None:
    with pytest.raises(IntegrityError, match="fk_events_"), db.begin_nested():
        db.execute(delete(Space))
    with pytest.raises(IntegrityError, match="fk_events_"):
        db.execute(delete(User))


def suggestion(rows: Rows, suggested: uuid.UUID) -> Recommendation:
    return Recommendation(
        membership_id=rows.me.id,
        suggested_id=suggested,
        wanted_skill_id=GIT,
        taught_skill_id=GIT,
        reasons=[],
        rule_version="1",
        input_hash=b"x",
    )


def test_a_suggestion_is_about_someone_else(db: Session, rows: Rows) -> None:
    assert refused(db, suggestion(rows, rows.me.id)) == "ck_recommendations_not_oneself"


def test_the_latest_suggestion_is_kept_once(db: Session, rows: Rows) -> None:
    other = rows.user_()
    db.add(other)
    db.flush()
    them = rows.membership(user_id=other.id)
    db.add(them)
    db.flush()
    twice = [suggestion(rows, them.id) for _ in range(2)]
    rule = "uq_recommendations_membership_id_suggested_id_wanted_skill_id"
    assert refused(db, *twice) == rule
