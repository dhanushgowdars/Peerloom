"""Latest suggestions (Phase 2).

Revision: 0002
Follows: 0001
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "recommendations",
        sa.Column("membership_id", sa.Uuid(), nullable=False),
        sa.Column("suggested_id", sa.Uuid(), nullable=False),
        sa.Column("wanted_skill_id", sa.Uuid(), nullable=False),
        sa.Column("taught_skill_id", sa.Uuid(), nullable=False),
        sa.Column("reasons", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("rule_version", sa.String(), nullable=False),
        sa.Column("input_hash", sa.LargeBinary(), nullable=False),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "membership_id <> suggested_id", name=op.f("ck_recommendations_not_oneself")
        ),
        sa.ForeignKeyConstraint(
            ["membership_id"],
            ["memberships.id"],
            name=op.f("fk_recommendations_membership_id"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["suggested_id"],
            ["memberships.id"],
            name=op.f("fk_recommendations_suggested_id"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["taught_skill_id"],
            ["skills.id"],
            name=op.f("fk_recommendations_taught_skill_id"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["wanted_skill_id"],
            ["skills.id"],
            name=op.f("fk_recommendations_wanted_skill_id"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_recommendations")),
        sa.UniqueConstraint(
            "membership_id",
            "suggested_id",
            "wanted_skill_id",
            name=op.f("uq_recommendations_membership_id_suggested_id_wanted_skill_id"),
        ),
    )
    op.create_index(
        op.f("ix_recommendations_suggested_id"), "recommendations", ["suggested_id"], unique=False
    )


def downgrade() -> None:
    op.drop_index(op.f("ix_recommendations_suggested_id"), table_name="recommendations")
    op.drop_table("recommendations")
