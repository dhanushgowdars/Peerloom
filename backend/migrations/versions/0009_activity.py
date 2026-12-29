"""Learning log, XP and notifications.

Revision: 0009
Follows: 0008
"""

import sqlalchemy as sa
from alembic import op

revision = "0009"
down_revision = "0008"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "notifications",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("kind", sa.String(), nullable=False),
        sa.Column("space_id", sa.Uuid(), nullable=True),
        sa.Column("subject_id", sa.Uuid(), nullable=True),
        sa.Column("read_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["space_id"], ["spaces.id"], name=op.f("fk_notifications_space_id"), ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name=op.f("fk_notifications_user_id"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_notifications")),
    )
    op.create_index(op.f("ix_notifications_space_id"), "notifications", ["space_id"], unique=False)
    op.create_index(
        op.f("ix_notifications_user_id_created_at"),
        "notifications",
        ["user_id", "created_at"],
        unique=False,
    )
    op.create_table(
        "learning_log",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("day", sa.Date(), nullable=False),
        sa.Column("minutes", sa.Integer(), nullable=False),
        sa.Column("skill_id", sa.Uuid(), nullable=True),
        sa.Column("note", sa.String(), nullable=True),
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
        sa.CheckConstraint("minutes BETWEEN 15 AND 720", name=op.f("ck_learning_log_minutes")),
        sa.ForeignKeyConstraint(
            ["skill_id"], ["skills.id"], name=op.f("fk_learning_log_skill_id"), ondelete="SET NULL"
        ),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name=op.f("fk_learning_log_user_id"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_learning_log")),
        sa.UniqueConstraint("user_id", "day", name=op.f("uq_learning_log_user_id_day")),
    )
    op.create_table(
        "xp_events",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("kind", sa.String(), nullable=False),
        sa.Column("source", sa.String(), nullable=False),
        sa.Column("points", sa.Integer(), nullable=False),
        sa.Column("day", sa.Date(), nullable=False),
        sa.Column("space_id", sa.Uuid(), nullable=True),
        sa.Column("skill_id", sa.Uuid(), nullable=True),
        sa.Column("partner_id", sa.Uuid(), nullable=True),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "kind IN ('profile', 'log', 'resource', 'goal', 'learned', 'taught', 'together',"
            " 'swap')",
            name=op.f("ck_xp_events_kind"),
        ),
        sa.CheckConstraint("points BETWEEN 0 AND 100", name=op.f("ck_xp_events_points")),
        sa.ForeignKeyConstraint(
            ["partner_id"], ["users.id"], name=op.f("fk_xp_events_partner_id"), ondelete="SET NULL"
        ),
        sa.ForeignKeyConstraint(
            ["skill_id"], ["skills.id"], name=op.f("fk_xp_events_skill_id"), ondelete="SET NULL"
        ),
        sa.ForeignKeyConstraint(
            ["space_id"], ["spaces.id"], name=op.f("fk_xp_events_space_id"), ondelete="SET NULL"
        ),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name=op.f("fk_xp_events_user_id"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_xp_events")),
        sa.UniqueConstraint(
            "user_id", "kind", "source", name=op.f("uq_xp_events_user_id_kind_source")
        ),
    )
    op.create_index(op.f("ix_xp_events_partner_id"), "xp_events", ["partner_id"], unique=False)
    op.create_index(
        op.f("ix_xp_events_space_id_created_at"),
        "xp_events",
        ["space_id", "created_at"],
        unique=False,
    )
    op.create_index(op.f("ix_xp_events_user_id_day"), "xp_events", ["user_id", "day"], unique=False)
    op.add_column(
        "memberships",
        sa.Column("on_leaderboard", sa.Boolean(), server_default=sa.text("false"), nullable=False),
    )


def downgrade() -> None:
    op.drop_column("memberships", "on_leaderboard")
    op.drop_index(op.f("ix_xp_events_user_id_day"), table_name="xp_events")
    op.drop_index(op.f("ix_xp_events_space_id_created_at"), table_name="xp_events")
    op.drop_index(op.f("ix_xp_events_partner_id"), table_name="xp_events")
    op.drop_table("xp_events")
    op.drop_table("learning_log")
    op.drop_index(op.f("ix_notifications_user_id_created_at"), table_name="notifications")
    op.drop_index(op.f("ix_notifications_space_id"), table_name="notifications")
    op.drop_table("notifications")
