"""Where someone was blocked, so that a block cannot tie a public name to an account.

Revision: 0013
Follows: 0012
"""

import sqlalchemy as sa
from alembic import op

revision = "0013"
down_revision = "0012"
branch_labels = None
depends_on = None

OLD = "uq_blocks_blocker_id_blocked_id"
NEW = "uq_blocks_blocker_id_blocked_id_place"


def upgrade() -> None:
    # Earlier blocks worked everywhere, and go on doing so.
    op.add_column(
        "blocks", sa.Column("place", sa.String(), server_default="everywhere", nullable=False)
    )
    op.create_check_constraint(
        op.f("ck_blocks_place"), "blocks", "place IN ('everywhere', 'discovery', 'community')"
    )
    op.drop_constraint(op.f(OLD), "blocks", type_="unique")
    op.create_unique_constraint(op.f(NEW), "blocks", ["blocker_id", "blocked_id", "place"])


def downgrade() -> None:
    # Without a place, two blocks of one person become one. The person stays blocked.
    op.execute(
        "DELETE FROM blocks a USING blocks b WHERE a.blocker_id = b.blocker_id"
        " AND a.blocked_id = b.blocked_id AND a.id > b.id"
    )
    op.drop_constraint(op.f(NEW), "blocks", type_="unique")
    op.create_unique_constraint(op.f(OLD), "blocks", ["blocker_id", "blocked_id"])
    op.drop_constraint(op.f("ck_blocks_place"), "blocks", type_="check")
    op.drop_column("blocks", "place")
