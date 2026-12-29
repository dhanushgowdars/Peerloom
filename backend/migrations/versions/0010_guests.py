"""Guests' private copies of the sample.

Revision: 0010
Follows: 0009
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0010"
down_revision = "0009"
branch_labels = None
depends_on = None

KEEP_APART = """
CREATE FUNCTION keep_apart_space() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF (SELECT sandbox_id FROM users WHERE id = NEW.user_id)
        IS DISTINCT FROM (SELECT sandbox_id FROM spaces WHERE id = NEW.space_id) THEN
        RAISE EXCEPTION 'a guest copy is separate'
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
END $$;
CREATE FUNCTION keep_apart_people() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    pair jsonb := to_jsonb(NEW);
    a uuid := coalesce(pair->>'sender_id', pair->>'blocker_id', pair->>'reporter_id')::uuid;
    b uuid := coalesce(pair->>'recipient_id', pair->>'blocked_id', pair->>'reported_id')::uuid;
BEGIN
    IF a IS NOT NULL AND (SELECT sandbox_id FROM users WHERE id = a)
        IS DISTINCT FROM (SELECT sandbox_id FROM users WHERE id = b) THEN
        RAISE EXCEPTION 'a guest copy is separate'
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
END $$
"""


def upgrade() -> None:
    op.create_table(
        "sandboxes",
        sa.Column("scenario", sa.String(), nullable=False),
        sa.Column("variant", sa.Integer(), nullable=False),
        sa.Column("profile", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column(
            "last_used_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("guest_id", sa.Uuid(), nullable=True),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_sandboxes")),
    )
    op.create_index(op.f("ix_sandboxes_expires_at"), "sandboxes", ["expires_at"], unique=False)
    op.add_column("spaces", sa.Column("sandbox_id", sa.Uuid(), nullable=True))
    op.create_index(op.f("ix_spaces_sandbox_id"), "spaces", ["sandbox_id"], unique=False)
    op.create_foreign_key(
        op.f("fk_spaces_sandbox_id"),
        "spaces",
        "sandboxes",
        ["sandbox_id"],
        ["id"],
        ondelete="CASCADE",
    )
    op.add_column("users", sa.Column("sandbox_id", sa.Uuid(), nullable=True))
    op.create_index(op.f("ix_users_sandbox_id"), "users", ["sandbox_id"], unique=False)
    op.create_foreign_key(
        op.f("fk_users_sandbox_id"),
        "users",
        "sandboxes",
        ["sandbox_id"],
        ["id"],
        ondelete="CASCADE",
    )
    op.execute(KEEP_APART)
    for table in ("memberships", "contacts", "blocks", "reports"):
        what = "space" if table == "memberships" else "people"
        op.execute(
            f"CREATE TRIGGER keep_apart BEFORE INSERT OR UPDATE ON {table}"
            f" FOR EACH ROW EXECUTE FUNCTION keep_apart_{what}()"
        )


def downgrade() -> None:
    # Guests are temporary, and nothing real can depend on them.
    op.execute(
        "DELETE FROM events WHERE space_id IN (SELECT id FROM spaces WHERE sandbox_id IS NOT NULL)"
    )
    op.execute("DELETE FROM sandboxes")
    for table in ("memberships", "contacts", "blocks", "reports"):
        op.execute(f"DROP TRIGGER keep_apart ON {table}")
    op.execute("DROP FUNCTION keep_apart_space()")
    op.execute("DROP FUNCTION keep_apart_people()")
    op.drop_constraint(op.f("fk_users_sandbox_id"), "users", type_="foreignkey")
    op.drop_index(op.f("ix_users_sandbox_id"), table_name="users")
    op.drop_column("users", "sandbox_id")
    op.drop_constraint(op.f("fk_spaces_sandbox_id"), "spaces", type_="foreignkey")
    op.drop_index(op.f("ix_spaces_sandbox_id"), table_name="spaces")
    op.drop_column("spaces", "sandbox_id")
    op.drop_index(op.f("ix_sandboxes_expires_at"), table_name="sandboxes")
    op.drop_table("sandboxes")
