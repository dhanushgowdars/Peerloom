"""The name that someone saw when they blocked a person.

Revision: 0011
Follows: 0010
"""

import sqlalchemy as sa
from alembic import op

revision = "0011"
down_revision = "0010"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("blocks", sa.Column("seen_name", sa.String(), nullable=True))


def downgrade() -> None:
    op.drop_column("blocks", "seen_name")
