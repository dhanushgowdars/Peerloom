"""One block for two people, and the name that someone has in a private pair (D89, D90).

Revision: 0015
Follows: 0014
"""

import sqlalchemy as sa
from alembic import op

revision = "0015"
down_revision = "0014"
branch_labels = None
depends_on = None

ONE = "uq_blocks_blocker_id_blocked_id"
EACH_PLACE = "uq_blocks_blocker_id_blocked_id_place"


def upgrade() -> None:
    # Someone could be blocked once in each place. The oldest block stays, with its name, and
    # now works everywhere.
    op.execute(
        "DELETE FROM blocks a USING blocks b WHERE a.blocker_id = b.blocker_id"
        " AND a.blocked_id = b.blocked_id AND (a.created_at, a.id) > (b.created_at, b.id)"
    )
    op.drop_constraint(op.f(EACH_PLACE), "blocks", type_="unique")
    op.create_unique_constraint(op.f(ONE), "blocks", ["blocker_id", "blocked_id"])
    op.drop_constraint(op.f("ck_blocks_place"), "blocks", type_="check")
    op.drop_column("blocks", "place")

    # A block in a community now also closes what waits between the two in discovery.
    op.execute(
        "UPDATE contacts c SET status = 'closed', answered_at = now() FROM blocks b"
        " WHERE c.status = 'pending' AND b.blocker_id IN (c.sender_id, c.recipient_id)"
        " AND b.blocked_id IN (c.sender_id, c.recipient_id)"
    )

    op.add_column("memberships", sa.Column("shown_name", sa.String(), nullable=True))
    # Existing pairs take the public name of those who are still in discovery with the profile
    # that they had when the pair was made. For everyone else it stays empty, so the account name
    # is shown as before: the partner has seen it already. A profile that is younger than the
    # pair is a new public person, and its name must not be tied to the old one.
    op.execute(
        "UPDATE memberships m SET shown_name = d.public_name FROM discovery_profiles d, spaces s"
        " WHERE d.user_id = m.user_id AND s.id = m.space_id AND s.kind = 'pair'"
        " AND d.created_at <= s.created_at"
    )
    # A pair is named after its two people. One that nobody is in has no names to hold.
    op.execute(
        "UPDATE spaces s SET name = (SELECT string_agg(coalesce(m.shown_name, u.display_name),"
        " ' and ' ORDER BY lower(coalesce(m.shown_name, u.display_name)))"
        " FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.space_id = s.id)"
        " WHERE s.kind = 'pair' AND EXISTS (SELECT FROM memberships m WHERE m.space_id = s.id"
        " AND m.status = 'active')"
    )


def downgrade() -> None:
    # The names of the pairs stay as they are, because account names were hidden from partners.
    op.drop_column("memberships", "shown_name")
    op.add_column(
        "blocks", sa.Column("place", sa.String(), server_default="everywhere", nullable=False)
    )
    op.create_check_constraint(
        op.f("ck_blocks_place"), "blocks", "place IN ('everywhere', 'discovery', 'community')"
    )
    op.drop_constraint(op.f(ONE), "blocks", type_="unique")
    op.create_unique_constraint(op.f(EACH_PLACE), "blocks", ["blocker_id", "blocked_id", "place"])
