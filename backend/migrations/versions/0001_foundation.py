"""Accounts, spaces, profiles and events (Phase 1).

Revision: 0001
Follows: nothing
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0001"
down_revision = None
branch_labels = None
depends_on = None


# Events are history, so they cannot be changed or deleted. The sample space is the one
# exception, because loading it again has to start from nothing.
KEEP_EVENTS = """
CREATE FUNCTION keep_events() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE' AND EXISTS (
        SELECT 1 FROM spaces WHERE id = OLD.space_id AND is_sample
    ) THEN
        RETURN OLD;
    END IF;
    RAISE EXCEPTION 'events are append-only' USING ERRCODE = 'integrity_constraint_violation';
END $$
"""


def upgrade() -> None:
    # Lets one constraint combine "same member" with "overlapping time".
    op.execute("CREATE EXTENSION IF NOT EXISTS btree_gist")
    op.create_table(
        "rate_limits",
        sa.Column("key_hash", sa.LargeBinary(), nullable=False),
        sa.Column("window_start", sa.DateTime(timezone=True), nullable=False),
        sa.Column("count", sa.Integer(), nullable=False),
        sa.PrimaryKeyConstraint("key_hash", name="pk_rate_limits"),
    )
    op.create_table(
        "spaces",
        sa.Column("name", sa.String(), nullable=False),
        sa.Column("time_zone", sa.String(), nullable=False),
        sa.Column("is_sample", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id", name="pk_spaces"),
    )
    op.create_table(
        "users",
        sa.Column("display_name", sa.String(), nullable=False),
        sa.Column("email", sa.String(), nullable=False),
        sa.Column("password_hash", sa.String(), nullable=True),
        sa.Column("time_zone", sa.String(), nullable=False),
        sa.Column("is_sample", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id", name="pk_users"),
    )
    op.create_index(
        "uq_users_email_lower", "users", [sa.literal_column("lower(email)")], unique=True
    )
    op.create_table(
        "events",
        sa.Column("space_id", sa.Uuid(), nullable=True),
        sa.Column("actor_id", sa.Uuid(), nullable=False),
        sa.Column("type", sa.String(), nullable=False),
        sa.Column("subject_id", sa.Uuid(), nullable=False),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["actor_id"], ["users.id"], name="fk_events_actor_id"),
        sa.ForeignKeyConstraint(["space_id"], ["spaces.id"], name="fk_events_space_id"),
        sa.PrimaryKeyConstraint("id", name="pk_events"),
    )
    op.create_index(
        "ix_events_space_id_created_at", "events", ["space_id", "created_at"], unique=False
    )
    op.create_table(
        "invites",
        sa.Column("space_id", sa.Uuid(), nullable=False),
        sa.Column("created_by", sa.Uuid(), nullable=False),
        sa.Column("code_hash", sa.LargeBinary(), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("max_uses", sa.Integer(), nullable=False),
        sa.Column("use_count", sa.Integer(), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint("max_uses BETWEEN 1 AND 500", name=op.f("ck_invites_max_uses")),
        sa.CheckConstraint("use_count BETWEEN 0 AND max_uses", name=op.f("ck_invites_use_count")),
        sa.ForeignKeyConstraint(["created_by"], ["users.id"], name="fk_invites_created_by"),
        sa.ForeignKeyConstraint(
            ["space_id"], ["spaces.id"], name="fk_invites_space_id", ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id", name="pk_invites"),
        sa.UniqueConstraint("code_hash", name="uq_invites_code_hash"),
    )
    op.create_index("ix_invites_space_id", "invites", ["space_id"], unique=False)
    op.create_table(
        "memberships",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("space_id", sa.Uuid(), nullable=False),
        sa.Column("role", sa.String(), nullable=False),
        sa.Column("status", sa.String(), nullable=False),
        sa.Column("weekly_limit", sa.Integer(), nullable=False),
        sa.Column("ended_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "(status = 'active') = (ended_at IS NULL)", name=op.f("ck_memberships_ended")
        ),
        sa.CheckConstraint("role IN ('member', 'organiser')", name=op.f("ck_memberships_role")),
        sa.CheckConstraint(
            "status IN ('active', 'left', 'removed')", name=op.f("ck_memberships_status")
        ),
        sa.CheckConstraint(
            "weekly_limit BETWEEN 1 AND 20", name=op.f("ck_memberships_weekly_limit")
        ),
        sa.ForeignKeyConstraint(
            ["space_id"], ["spaces.id"], name="fk_memberships_space_id", ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name="fk_memberships_user_id", ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id", name="pk_memberships"),
        sa.UniqueConstraint("user_id", "space_id", name="uq_memberships_user_id_space_id"),
    )
    op.create_index(
        "ix_memberships_space_id_status", "memberships", ["space_id", "status"], unique=False
    )
    op.create_table(
        "skills",
        sa.Column("space_id", sa.Uuid(), nullable=True),
        sa.Column("name", sa.String(), nullable=False),
        sa.Column("area", sa.String(), nullable=False),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["space_id"], ["spaces.id"], name="fk_skills_space_id", ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id", name="pk_skills"),
    )
    op.create_index(
        "uq_skills_space_name",
        "skills",
        ["space_id", sa.literal_column("lower(name)")],
        unique=True,
        postgresql_nulls_not_distinct=True,
    )
    op.create_table(
        "user_sessions",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("token_hash", sa.LargeBinary(), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name="fk_user_sessions_user_id", ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id", name="pk_user_sessions"),
        sa.UniqueConstraint("token_hash", name="uq_user_sessions_token_hash"),
    )
    op.create_index("ix_user_sessions_user_id", "user_sessions", ["user_id"], unique=False)
    op.create_table(
        "availability",
        sa.Column("membership_id", sa.Uuid(), nullable=False),
        sa.Column("weekday", sa.Integer(), nullable=False),
        sa.Column("start_minute", sa.Integer(), nullable=False),
        sa.Column("end_minute", sa.Integer(), nullable=False),
        sa.Column("time_zone", sa.String(), nullable=False),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        postgresql.ExcludeConstraint(
            (sa.literal_column("membership_id"), "="),
            (sa.literal_column("weekday"), "="),
            (sa.literal_column("int4range(start_minute, end_minute)"), "&&"),
            using="gist",
            name="ex_availability_no_overlap",
        ),
        sa.CheckConstraint(
            "start_minute >= 0 AND start_minute < end_minute AND end_minute <= 1440",
            name=op.f("ck_availability_minutes"),
        ),
        sa.CheckConstraint("weekday BETWEEN 0 AND 6", name=op.f("ck_availability_weekday")),
        sa.ForeignKeyConstraint(
            ["membership_id"],
            ["memberships.id"],
            name="fk_availability_membership_id",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_availability"),
    )
    op.create_table(
        "goals",
        sa.Column("membership_id", sa.Uuid(), nullable=False),
        sa.Column("skill_id", sa.Uuid(), nullable=False),
        sa.Column("text", sa.String(), nullable=False),
        sa.Column("target_date", sa.Date(), nullable=True),
        sa.Column("status", sa.String(), nullable=False),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "status IN ('active', 'achieved', 'dropped')", name=op.f("ck_goals_status")
        ),
        sa.ForeignKeyConstraint(
            ["membership_id"], ["memberships.id"], name="fk_goals_membership_id", ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["skill_id"], ["skills.id"], name="fk_goals_skill_id", ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id", name="pk_goals"),
    )
    op.create_index("ix_goals_membership_id", "goals", ["membership_id"], unique=False)
    op.create_table(
        "member_skills",
        sa.Column("membership_id", sa.Uuid(), nullable=False),
        sa.Column("skill_id", sa.Uuid(), nullable=False),
        sa.Column("direction", sa.String(), nullable=False),
        sa.Column("level", sa.Integer(), nullable=False),
        sa.Column("target_level", sa.Integer(), nullable=True),
        sa.Column("open_to_requests", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "(direction = 'teach' AND level BETWEEN 1 AND 3 AND target_level IS NULL)"
            " OR (direction = 'learn' AND level BETWEEN 0 AND 2"
            " AND target_level IS NOT NULL AND target_level BETWEEN level + 1 AND 3)",
            name=op.f("ck_member_skills_levels"),
        ),
        sa.CheckConstraint(
            "direction IN ('teach', 'learn')", name=op.f("ck_member_skills_direction")
        ),
        sa.ForeignKeyConstraint(
            ["membership_id"],
            ["memberships.id"],
            name="fk_member_skills_membership_id",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["skill_id"], ["skills.id"], name="fk_member_skills_skill_id", ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id", name="pk_member_skills"),
        sa.UniqueConstraint(
            "membership_id",
            "skill_id",
            "direction",
            name="uq_member_skills_membership_id_skill_id_direction",
        ),
    )
    op.create_index(
        "ix_member_skills_skill_id_direction",
        "member_skills",
        ["skill_id", "direction"],
        unique=False,
    )
    op.create_table(
        "skill_links",
        sa.Column("skill_a_id", sa.Uuid(), nullable=False),
        sa.Column("skill_b_id", sa.Uuid(), nullable=False),
        sa.Column("kind", sa.String(), nullable=False),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint("kind IN ('related', 'needed_first')", name=op.f("ck_skill_links_kind")),
        sa.CheckConstraint("skill_a_id <> skill_b_id", name=op.f("ck_skill_links_not_itself")),
        sa.ForeignKeyConstraint(
            ["skill_a_id"], ["skills.id"], name="fk_skill_links_skill_a_id", ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["skill_b_id"], ["skills.id"], name="fk_skill_links_skill_b_id", ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id", name="pk_skill_links"),
    )
    op.create_index(
        "uq_skill_links_pair",
        "skill_links",
        [
            sa.literal_column("least(skill_a_id, skill_b_id)"),
            sa.literal_column("greatest(skill_a_id, skill_b_id)"),
            "kind",
        ],
        unique=True,
    )
    op.execute(KEEP_EVENTS)
    op.execute(
        "CREATE TRIGGER keep_events BEFORE UPDATE OR DELETE ON events"
        " FOR EACH ROW EXECUTE FUNCTION keep_events()"
    )


def downgrade() -> None:
    op.drop_index("uq_skill_links_pair", table_name="skill_links")
    op.drop_table("skill_links")
    op.drop_index("ix_member_skills_skill_id_direction", table_name="member_skills")
    op.drop_table("member_skills")
    op.drop_index("ix_goals_membership_id", table_name="goals")
    op.drop_table("goals")
    op.drop_table("availability")
    op.drop_index("ix_user_sessions_user_id", table_name="user_sessions")
    op.drop_table("user_sessions")
    op.drop_index("uq_skills_space_name", table_name="skills", postgresql_nulls_not_distinct=True)
    op.drop_table("skills")
    op.drop_index("ix_memberships_space_id_status", table_name="memberships")
    op.drop_table("memberships")
    op.drop_index("ix_invites_space_id", table_name="invites")
    op.drop_table("invites")
    op.drop_index("ix_events_space_id_created_at", table_name="events")
    op.drop_table("events")
    op.drop_index("uq_users_email_lower", table_name="users")
    op.drop_table("users")
    op.drop_table("spaces")
    op.drop_table("rate_limits")
    op.execute("DROP FUNCTION keep_events")
    op.execute("DROP EXTENSION btree_gist")
