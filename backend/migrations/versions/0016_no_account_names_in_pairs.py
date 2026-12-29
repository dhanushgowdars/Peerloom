"""No account name in older private pairs (D92).

Revision: 0016
Follows: 0015
"""

from alembic import op

revision = "0016"
down_revision = "0015"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # 0015 left some names of older pairs empty, so the account name was still shown there. A
    # deleted account stays empty, because it is "Former member" everywhere.
    op.execute(
        "UPDATE memberships m SET shown_name = 'Study partner' FROM users u, spaces s"
        " WHERE u.id = m.user_id AND s.id = m.space_id AND s.kind = 'pair'"
        " AND m.shown_name IS NULL AND u.deleted_at IS NULL"
    )
    # As in 0015. Pairs that everyone has left are included here, because their name could still
    # hold an account name.
    op.execute(
        "UPDATE spaces s SET name = (SELECT string_agg(coalesce(m.shown_name, u.display_name),"
        " ' and ' ORDER BY lower(coalesce(m.shown_name, u.display_name)))"
        " FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.space_id = s.id)"
        " WHERE s.kind = 'pair' AND EXISTS (SELECT FROM memberships m WHERE m.space_id = s.id"
        " AND m.shown_name = 'Study partner')"
    )


def downgrade() -> None:
    pass  # The hidden names stay hidden.
