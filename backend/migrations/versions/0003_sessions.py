"""Requests, swaps, sessions, seats, bookings and reflections (Phase 3).

Revision: 0003
Follows: 0002
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None


# A finished request, swap or session stays finished, whatever the application does.
KEEP_FINAL = """
CREATE FUNCTION keep_final_status() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF OLD.status <> TG_ARGV[0] AND NEW.status <> OLD.status THEN
        RAISE EXCEPTION '% status is final', TG_TABLE_NAME
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
END $$
"""
OPEN_STATUS = {"requests": "pending", "swaps": "pending", "sessions": "confirmed"}


def upgrade() -> None:
    op.create_table(
        "idempotency_keys",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("space_id", sa.Uuid(), nullable=False),
        sa.Column("key", sa.String(), nullable=False),
        sa.Column("request_hash", sa.LargeBinary(), nullable=False),
        sa.Column("response", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name=op.f("fk_idempotency_keys_user_id"), ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["space_id"],
            ["spaces.id"],
            name=op.f("fk_idempotency_keys_space_id"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_idempotency_keys")),
        sa.UniqueConstraint("user_id", "key", name=op.f("uq_idempotency_keys_user_id_key")),
    )
    op.create_index(
        op.f("ix_idempotency_keys_created_at"), "idempotency_keys", ["created_at"], unique=False
    )
    op.create_table(
        "requests",
        sa.Column("space_id", sa.Uuid(), nullable=False),
        sa.Column("sender_id", sa.Uuid(), nullable=False),
        sa.Column("recipient_id", sa.Uuid(), nullable=False),
        sa.Column("teacher_id", sa.Uuid(), nullable=False),
        sa.Column("skill_id", sa.Uuid(), nullable=False),
        sa.Column("starts_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("ends_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("message", sa.String(), nullable=True),
        sa.Column("status", sa.String(), nullable=False),
        sa.Column("previous_id", sa.Uuid(), nullable=True),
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
            "status IN ('pending', 'accepted', 'declined', 'withdrawn', 'expired')",
            name=op.f("ck_requests_status"),
        ),
        sa.CheckConstraint("ends_at > starts_at", name=op.f("ck_requests_times")),
        sa.CheckConstraint("expires_at <= starts_at", name=op.f("ck_requests_expiry")),
        sa.CheckConstraint("sender_id <> recipient_id", name=op.f("ck_requests_not_oneself")),
        sa.CheckConstraint(
            "teacher_id IN (sender_id, recipient_id)", name=op.f("ck_requests_teacher")
        ),
        sa.ForeignKeyConstraint(
            ["previous_id"],
            ["requests.id"],
            name=op.f("fk_requests_previous_id"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["recipient_id"],
            ["memberships.id"],
            name=op.f("fk_requests_recipient_id"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["sender_id"],
            ["memberships.id"],
            name=op.f("fk_requests_sender_id"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["skill_id"], ["skills.id"], name=op.f("fk_requests_skill_id"), ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["space_id"], ["spaces.id"], name=op.f("fk_requests_space_id"), ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["teacher_id"],
            ["memberships.id"],
            name=op.f("fk_requests_teacher_id"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_requests")),
        sa.UniqueConstraint("previous_id", name=op.f("uq_requests_previous_id")),
    )
    op.create_index(op.f("ix_requests_recipient_id"), "requests", ["recipient_id"], unique=False)
    op.create_index(
        op.f("ix_requests_space_id_status"), "requests", ["space_id", "status"], unique=False
    )
    op.create_index(
        "uq_requests_waiting",
        "requests",
        ["sender_id", "recipient_id", "teacher_id", "skill_id"],
        unique=True,
        postgresql_where=sa.text("status = 'pending'"),
    )
    op.create_table(
        "swaps",
        sa.Column("space_id", sa.Uuid(), nullable=False),
        sa.Column("proposer_id", sa.Uuid(), nullable=False),
        sa.Column("partner_id", sa.Uuid(), nullable=False),
        sa.Column("first_request_id", sa.Uuid(), nullable=False),
        sa.Column("second_request_id", sa.Uuid(), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("status", sa.String(), nullable=False),
        sa.Column("proposer_accepted_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("partner_accepted_at", sa.DateTime(timezone=True), nullable=True),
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
            "(status = 'accepted') = (partner_accepted_at IS NOT NULL)", name=op.f("ck_swaps_both")
        ),
        sa.CheckConstraint(
            "status IN ('pending', 'accepted', 'declined', 'withdrawn', 'expired')",
            name=op.f("ck_swaps_status"),
        ),
        sa.CheckConstraint(
            "first_request_id <> second_request_id", name=op.f("ck_swaps_two_requests")
        ),
        sa.CheckConstraint("proposer_id <> partner_id", name=op.f("ck_swaps_not_oneself")),
        sa.ForeignKeyConstraint(
            ["first_request_id"],
            ["requests.id"],
            name=op.f("fk_swaps_first_request_id"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["partner_id"], ["memberships.id"], name=op.f("fk_swaps_partner_id"), ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["proposer_id"],
            ["memberships.id"],
            name=op.f("fk_swaps_proposer_id"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["second_request_id"],
            ["requests.id"],
            name=op.f("fk_swaps_second_request_id"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["space_id"], ["spaces.id"], name=op.f("fk_swaps_space_id"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_swaps")),
        sa.UniqueConstraint("first_request_id", name=op.f("uq_swaps_first_request_id")),
        sa.UniqueConstraint("second_request_id", name=op.f("uq_swaps_second_request_id")),
    )
    op.create_index(op.f("ix_swaps_partner_id"), "swaps", ["partner_id"], unique=False)
    op.create_index(op.f("ix_swaps_proposer_id"), "swaps", ["proposer_id"], unique=False)
    op.create_table(
        "sessions",
        sa.Column("space_id", sa.Uuid(), nullable=False),
        sa.Column("teacher_id", sa.Uuid(), nullable=False),
        sa.Column("skill_id", sa.Uuid(), nullable=False),
        sa.Column("request_id", sa.Uuid(), nullable=False),
        sa.Column("swap_id", sa.Uuid(), nullable=True),
        sa.Column("starts_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("ends_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("seat_count", sa.Integer(), nullable=False),
        sa.Column("status", sa.String(), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("agenda", sa.String(), nullable=True),
        sa.Column("notes", sa.String(), nullable=True),
        sa.Column("meeting_link", sa.String(), nullable=True),
        sa.Column("kept_at", sa.DateTime(timezone=True), nullable=True),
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
        sa.CheckConstraint("meeting_link LIKE 'https://%%'", name=op.f("ck_sessions_meeting_link")),
        sa.CheckConstraint(
            "status IN ('confirmed', 'completed', 'cancelled', 'not_held')",
            name=op.f("ck_sessions_status"),
        ),
        sa.CheckConstraint("ends_at > starts_at", name=op.f("ck_sessions_times")),
        sa.CheckConstraint("seat_count BETWEEN 1 AND 3", name=op.f("ck_sessions_seat_count")),
        sa.ForeignKeyConstraint(
            ["request_id"], ["requests.id"], name=op.f("fk_sessions_request_id"), ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["skill_id"], ["skills.id"], name=op.f("fk_sessions_skill_id"), ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["space_id"], ["spaces.id"], name=op.f("fk_sessions_space_id"), ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["swap_id"], ["swaps.id"], name=op.f("fk_sessions_swap_id"), ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["teacher_id"],
            ["memberships.id"],
            name=op.f("fk_sessions_teacher_id"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_sessions")),
        sa.UniqueConstraint("request_id", name=op.f("uq_sessions_request_id")),
    )
    op.create_index(
        op.f("ix_sessions_space_id_starts_at"), "sessions", ["space_id", "starts_at"], unique=False
    )
    op.create_index(op.f("ix_sessions_swap_id"), "sessions", ["swap_id"], unique=False)
    op.create_index(
        op.f("ix_sessions_teacher_id_starts_at"),
        "sessions",
        ["teacher_id", "starts_at"],
        unique=False,
    )
    op.create_table(
        "bookings",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("session_id", sa.Uuid(), nullable=False),
        sa.Column("during", postgresql.TSTZRANGE(), nullable=False),
        sa.Column("status", sa.String(), nullable=False),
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
        postgresql.ExcludeConstraint(
            (sa.literal_column("user_id"), "="),
            (sa.literal_column("during"), "&&"),
            where=sa.text("status = 'active'"),
            using="gist",
            name="ex_bookings_no_overlap",
        ),
        sa.CheckConstraint("status IN ('active', 'released')", name=op.f("ck_bookings_status")),
        sa.CheckConstraint("NOT isempty(during)", name=op.f("ck_bookings_during")),
        sa.ForeignKeyConstraint(
            ["session_id"], ["sessions.id"], name=op.f("fk_bookings_session_id"), ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name=op.f("fk_bookings_user_id"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_bookings")),
    )
    op.create_index(op.f("ix_bookings_session_id"), "bookings", ["session_id"], unique=False)
    op.create_table(
        "reflections",
        sa.Column("session_id", sa.Uuid(), nullable=False),
        sa.Column("author_id", sa.Uuid(), nullable=False),
        sa.Column("happened", sa.Boolean(), nullable=False),
        sa.Column("note", sa.String(), nullable=True),
        sa.Column("new_level", sa.Integer(), nullable=True),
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
        sa.CheckConstraint("new_level BETWEEN 1 AND 3", name=op.f("ck_reflections_new_level")),
        sa.ForeignKeyConstraint(
            ["author_id"],
            ["memberships.id"],
            name=op.f("fk_reflections_author_id"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["session_id"],
            ["sessions.id"],
            name=op.f("fk_reflections_session_id"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_reflections")),
        sa.UniqueConstraint(
            "session_id", "author_id", name=op.f("uq_reflections_session_id_author_id")
        ),
    )
    op.create_index(op.f("ix_reflections_author_id"), "reflections", ["author_id"], unique=False)
    op.create_table(
        "seats",
        sa.Column("session_id", sa.Uuid(), nullable=False),
        sa.Column("learner_id", sa.Uuid(), nullable=False),
        sa.Column("status", sa.String(), nullable=False),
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
            "status IN ('active', 'left', 'released')", name=op.f("ck_seats_status")
        ),
        sa.ForeignKeyConstraint(
            ["learner_id"], ["memberships.id"], name=op.f("fk_seats_learner_id"), ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["session_id"], ["sessions.id"], name=op.f("fk_seats_session_id"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_seats")),
    )
    op.create_index(op.f("ix_seats_learner_id"), "seats", ["learner_id"], unique=False)
    op.create_index(
        "uq_seats_active",
        "seats",
        ["session_id", "learner_id"],
        unique=True,
        postgresql_where=sa.text("status = 'active'"),
    )
    op.alter_column("events", "actor_id", existing_type=sa.UUID(), nullable=True)
    op.execute(KEEP_FINAL)
    for table, status in OPEN_STATUS.items():
        op.execute(
            f"CREATE TRIGGER keep_final_status BEFORE UPDATE OF status ON {table}"
            f" FOR EACH ROW EXECUTE FUNCTION keep_final_status('{status}')"
        )


def downgrade() -> None:
    # This stops if a request has expired, because that event has no actor and cannot be deleted.
    op.alter_column("events", "actor_id", existing_type=sa.UUID(), nullable=False)
    op.drop_index(
        "uq_seats_active", table_name="seats", postgresql_where=sa.text("status = 'active'")
    )
    op.drop_index(op.f("ix_seats_learner_id"), table_name="seats")
    op.drop_table("seats")
    op.drop_index(op.f("ix_reflections_author_id"), table_name="reflections")
    op.drop_table("reflections")
    op.drop_index(op.f("ix_bookings_session_id"), table_name="bookings")
    op.drop_table("bookings")
    op.drop_index(op.f("ix_sessions_teacher_id_starts_at"), table_name="sessions")
    op.drop_index(op.f("ix_sessions_swap_id"), table_name="sessions")
    op.drop_index(op.f("ix_sessions_space_id_starts_at"), table_name="sessions")
    op.drop_table("sessions")
    op.drop_index(op.f("ix_swaps_proposer_id"), table_name="swaps")
    op.drop_index(op.f("ix_swaps_partner_id"), table_name="swaps")
    op.drop_table("swaps")
    op.drop_index(
        "uq_requests_waiting", table_name="requests", postgresql_where=sa.text("status = 'pending'")
    )
    op.drop_index(op.f("ix_requests_space_id_status"), table_name="requests")
    op.drop_index(op.f("ix_requests_recipient_id"), table_name="requests")
    op.drop_table("requests")
    op.drop_index(op.f("ix_idempotency_keys_created_at"), table_name="idempotency_keys")
    op.drop_table("idempotency_keys")
    op.execute("DROP FUNCTION keep_final_status")
