"""Opt-in discovery, contacts, private pairs, blocking and reports.

Revision: 0007
Follows: 0006
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0007"
down_revision = "0006"
branch_labels = None
depends_on = None

# A pair never has a third person, now or later, and nobody in it has power over the other.
KEEP_PAIR = """
CREATE FUNCTION keep_pair() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF EXISTS (SELECT 1 FROM spaces WHERE id = NEW.space_id AND kind = 'pair' FOR UPDATE) THEN
        IF NEW.role <> 'member' THEN
            RAISE EXCEPTION 'a pair has no organiser'
                USING ERRCODE = 'integrity_constraint_violation';
        END IF;
        IF (SELECT count(*) FROM memberships
            WHERE space_id = NEW.space_id AND id <> NEW.id) > 1 THEN
            RAISE EXCEPTION 'a pair has two people'
                USING ERRCODE = 'integrity_constraint_violation';
        END IF;
    END IF;
    RETURN NEW;
END $$
"""
# Without this, a pair would become an ordinary space without an organiser.
STOP_IF_PAIRS = """
DO $$ BEGIN
    IF EXISTS (SELECT 1 FROM spaces WHERE kind = 'pair') THEN
        RAISE EXCEPTION 'private pairs exist, so this cannot go back';
    END IF;
END $$
"""


def upgrade() -> None:
    op.create_table(
        "blocks",
        sa.Column("blocker_id", sa.Uuid(), nullable=False),
        sa.Column("blocked_id", sa.Uuid(), nullable=False),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint("blocker_id <> blocked_id", name=op.f("ck_blocks_not_oneself")),
        sa.ForeignKeyConstraint(
            ["blocked_id"], ["users.id"], name=op.f("fk_blocks_blocked_id"), ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["blocker_id"], ["users.id"], name=op.f("fk_blocks_blocker_id"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_blocks")),
        sa.UniqueConstraint(
            "blocker_id", "blocked_id", name=op.f("uq_blocks_blocker_id_blocked_id")
        ),
    )
    op.create_index(op.f("ix_blocks_blocked_id"), "blocks", ["blocked_id"], unique=False)
    op.create_table(
        "discovery_profiles",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("public_id", sa.Uuid(), nullable=False),
        sa.Column("public_name", sa.String(), nullable=False),
        sa.Column("show_languages", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("show_country", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("show_city", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column(
            "show_institution", sa.Boolean(), server_default=sa.text("false"), nullable=False
        ),
        sa.Column("show_department", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column(
            "usual_times",
            postgresql.ARRAY(sa.String()),
            server_default=sa.text("'{}'"),
            nullable=False,
        ),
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
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name=op.f("fk_discovery_profiles_user_id"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("user_id", name=op.f("pk_discovery_profiles")),
        sa.UniqueConstraint("public_id", name=op.f("uq_discovery_profiles_public_id")),
    )
    op.create_table(
        "reports",
        sa.Column("reporter_id", sa.Uuid(), nullable=True),
        sa.Column("reported_id", sa.Uuid(), nullable=False),
        sa.Column("reason", sa.String(), nullable=False),
        sa.Column("detail", sa.String(), nullable=True),
        sa.Column("evidence", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("status", sa.String(), nullable=False),
        sa.Column("resolved_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "reason IN ('harassment', 'unsafe_link', 'pretending', 'spam', 'other')",
            name=op.f("ck_reports_reason"),
        ),
        sa.CheckConstraint("status IN ('open', 'resolved')", name=op.f("ck_reports_status")),
        sa.ForeignKeyConstraint(
            ["reported_id"], ["users.id"], name=op.f("fk_reports_reported_id"), ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["reporter_id"], ["users.id"], name=op.f("fk_reports_reporter_id"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_reports")),
    )
    op.create_index(op.f("ix_reports_reported_id"), "reports", ["reported_id"], unique=False)
    op.create_index(op.f("ix_reports_reporter_id"), "reports", ["reporter_id"], unique=False)
    op.create_index(
        op.f("ix_reports_status_created_at"), "reports", ["status", "created_at"], unique=False
    )
    op.create_table(
        "contacts",
        sa.Column("sender_id", sa.Uuid(), nullable=False),
        sa.Column("recipient_id", sa.Uuid(), nullable=False),
        sa.Column("skill_id", sa.Uuid(), nullable=False),
        sa.Column("kind", sa.String(), nullable=False),
        sa.Column("status", sa.String(), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("answered_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("space_id", sa.Uuid(), nullable=True),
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
            "kind IN ('learn_from', 'teach', 'together')", name=op.f("ck_contacts_kind")
        ),
        sa.CheckConstraint(
            "status = 'accepted' OR space_id IS NULL", name=op.f("ck_contacts_space")
        ),
        sa.CheckConstraint(
            "status IN ('pending', 'accepted', 'declined', 'withdrawn', 'expired', 'closed')",
            name=op.f("ck_contacts_status"),
        ),
        sa.CheckConstraint("sender_id <> recipient_id", name=op.f("ck_contacts_not_oneself")),
        sa.ForeignKeyConstraint(
            ["recipient_id"],
            ["users.id"],
            name=op.f("fk_contacts_recipient_id"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["sender_id"], ["users.id"], name=op.f("fk_contacts_sender_id"), ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["skill_id"], ["skills.id"], name=op.f("fk_contacts_skill_id"), ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["space_id"], ["spaces.id"], name=op.f("fk_contacts_space_id"), ondelete="SET NULL"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_contacts")),
    )
    op.create_index(
        op.f("ix_contacts_recipient_id_status"),
        "contacts",
        ["recipient_id", "status"],
        unique=False,
    )
    op.create_index(
        op.f("ix_contacts_sender_id_created_at"),
        "contacts",
        ["sender_id", "created_at"],
        unique=False,
    )
    op.create_index(op.f("ix_contacts_space_id"), "contacts", ["space_id"], unique=False)
    op.create_index(
        "uq_contacts_waiting",
        "contacts",
        [
            sa.literal_column("least(sender_id, recipient_id)"),
            sa.literal_column("greatest(sender_id, recipient_id)"),
        ],
        unique=True,
        postgresql_where=sa.text("status = 'pending'"),
    )
    op.create_table(
        "discovery_skills",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("skill_id", sa.Uuid(), nullable=False),
        sa.Column("direction", sa.String(), nullable=False),
        sa.Column("level", sa.Integer(), nullable=False),
        sa.Column("target_level", sa.Integer(), nullable=True),
        sa.Column("study_together", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "(direction = 'teach' AND level BETWEEN 1 AND 3 AND target_level IS NULL)"
            " OR (direction = 'learn' AND level BETWEEN 0 AND 2"
            " AND target_level IS NOT NULL AND target_level BETWEEN level + 1 AND 3)",
            name=op.f("ck_discovery_skills_levels"),
        ),
        sa.CheckConstraint(
            "direction = 'learn' OR NOT study_together",
            name=op.f("ck_discovery_skills_study_together"),
        ),
        sa.CheckConstraint(
            "direction IN ('teach', 'learn')", name=op.f("ck_discovery_skills_direction")
        ),
        sa.ForeignKeyConstraint(
            ["skill_id"],
            ["skills.id"],
            name=op.f("fk_discovery_skills_skill_id"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["discovery_profiles.user_id"],
            name=op.f("fk_discovery_skills_user_id"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_discovery_skills")),
        sa.UniqueConstraint(
            "user_id",
            "skill_id",
            "direction",
            name=op.f("uq_discovery_skills_user_id_skill_id_direction"),
        ),
    )
    op.create_index(
        op.f("ix_discovery_skills_skill_id_direction_level"),
        "discovery_skills",
        ["skill_id", "direction", "level"],
        unique=False,
    )
    op.add_column(
        "spaces", sa.Column("kind", sa.String(), server_default=sa.text("'group'"), nullable=False)
    )
    op.add_column("users", sa.Column("suspended_at", sa.DateTime(timezone=True), nullable=True))
    op.create_check_constraint(op.f("ck_spaces_kind"), "spaces", "kind IN ('group', 'pair')")
    op.execute(KEEP_PAIR)
    op.execute(
        "CREATE TRIGGER keep_pair BEFORE INSERT OR UPDATE ON memberships"
        " FOR EACH ROW EXECUTE FUNCTION keep_pair()"
    )


def downgrade() -> None:
    op.execute(STOP_IF_PAIRS)
    op.execute("DROP TRIGGER keep_pair ON memberships")
    op.execute("DROP FUNCTION keep_pair()")
    op.drop_column("users", "suspended_at")
    op.drop_column("spaces", "kind")
    op.drop_index(
        op.f("ix_discovery_skills_skill_id_direction_level"), table_name="discovery_skills"
    )
    op.drop_table("discovery_skills")
    op.drop_index(
        "uq_contacts_waiting", table_name="contacts", postgresql_where=sa.text("status = 'pending'")
    )
    op.drop_index(op.f("ix_contacts_space_id"), table_name="contacts")
    op.drop_index(op.f("ix_contacts_sender_id_created_at"), table_name="contacts")
    op.drop_index(op.f("ix_contacts_recipient_id_status"), table_name="contacts")
    op.drop_table("contacts")
    op.drop_index(op.f("ix_reports_status_created_at"), table_name="reports")
    op.drop_index(op.f("ix_reports_reporter_id"), table_name="reports")
    op.drop_index(op.f("ix_reports_reported_id"), table_name="reports")
    op.drop_table("reports")
    op.drop_table("discovery_profiles")
    op.drop_index(op.f("ix_blocks_blocked_id"), table_name="blocks")
    op.drop_table("blocks")
