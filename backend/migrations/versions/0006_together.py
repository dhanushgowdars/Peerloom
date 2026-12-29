"""Sessions where nobody teaches.

Revision: 0006
Follows: 0005
"""

import sqlalchemy as sa
from alembic import op

revision = "0006"
down_revision = "0005"
branch_labels = None
depends_on = None

STOP_IF_TOGETHER = """
DO $$ BEGIN
    IF EXISTS (SELECT 1 FROM requests WHERE kind = 'together')
        OR EXISTS (SELECT 1 FROM sessions WHERE kind = 'together') THEN
        RAISE EXCEPTION 'sessions without a teacher exist, so this cannot go back';
    END IF;
END $$
"""


def upgrade() -> None:
    op.add_column(
        "recommendations",
        sa.Column("kind", sa.String(), server_default=sa.text("'helper'"), nullable=False),
    )
    op.drop_constraint(
        op.f("uq_recommendations_membership_id_suggested_id_wanted_skill_id"),
        "recommendations",
        type_="unique",
    )
    op.create_unique_constraint(
        "uq_recommendations_suggestion",
        "recommendations",
        ["membership_id", "suggested_id", "wanted_skill_id", "kind"],
    )
    op.add_column(
        "requests",
        sa.Column("kind", sa.String(), server_default=sa.text("'teach'"), nullable=False),
    )
    op.drop_index(
        op.f("uq_requests_waiting"),
        table_name="requests",
        postgresql_where="((status)::text = 'pending'::text)",
    )
    op.create_index(
        "uq_requests_waiting",
        "requests",
        ["sender_id", "recipient_id", "teacher_id", "skill_id", "kind"],
        unique=True,
        postgresql_where=sa.text("status = 'pending'"),
    )
    op.add_column(
        "sessions",
        sa.Column("kind", sa.String(), server_default=sa.text("'teach'"), nullable=False),
    )
    for table in ("requests", "sessions"):
        op.create_check_constraint(op.f(f"ck_{table}_kind"), table, "kind IN ('teach', 'together')")
    op.create_check_constraint(
        op.f("ck_recommendations_kind"), "recommendations", "kind IN ('helper', 'together')"
    )


def downgrade() -> None:
    # Suggestions are made again when needed. Sessions without a teacher cannot become lessons.
    op.execute(STOP_IF_TOGETHER)
    op.execute("DELETE FROM recommendations WHERE kind = 'together'")
    op.drop_column("sessions", "kind")
    op.drop_index(
        "uq_requests_waiting", table_name="requests", postgresql_where=sa.text("status = 'pending'")
    )
    op.create_index(
        op.f("uq_requests_waiting"),
        "requests",
        ["sender_id", "recipient_id", "teacher_id", "skill_id"],
        unique=True,
        postgresql_where="((status)::text = 'pending'::text)",
    )
    op.drop_column("requests", "kind")
    op.drop_constraint("uq_recommendations_suggestion", "recommendations", type_="unique")
    op.create_unique_constraint(
        op.f("uq_recommendations_membership_id_suggested_id_wanted_skill_id"),
        "recommendations",
        ["membership_id", "suggested_id", "wanted_skill_id"],
        postgresql_nulls_not_distinct=False,
    )
    op.drop_column("recommendations", "kind")
