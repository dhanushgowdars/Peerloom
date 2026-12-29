"""Indexes that make deleting a guest's copy fast.

Revision: 0012
Follows: 0011
"""

from alembic import op

revision = "0012"
down_revision = "0011"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_index(op.f("ix_events_actor_id"), "events", ["actor_id"])
    op.create_index(op.f("ix_requests_teacher_id"), "requests", ["teacher_id"])


def downgrade() -> None:
    op.drop_index(op.f("ix_requests_teacher_id"), table_name="requests")
    op.drop_index(op.f("ix_events_actor_id"), table_name="events")
