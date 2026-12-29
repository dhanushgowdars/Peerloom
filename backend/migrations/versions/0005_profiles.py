"""Study profiles, portraits, and who would learn together.

Revision: 0005
Follows: 0004
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0005"
down_revision = "0004"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "institutions",
        sa.Column("name", sa.String(), nullable=False),
        sa.Column("city", sa.String(), nullable=True),
        sa.Column("country_code", sa.String(), nullable=False),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "country_code ~ '^[A-Z]{2}$'", name=op.f("ck_institutions_country_code")
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_institutions")),
    )
    op.create_index(
        "uq_institutions_name",
        "institutions",
        [sa.literal_column("lower(name)"), "country_code"],
        unique=True,
    )
    op.create_table(
        "learner_profiles",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("institution_id", sa.Uuid(), nullable=True),
        sa.Column("department", sa.String(), nullable=True),
        sa.Column("semester", sa.Integer(), nullable=True),
        sa.Column("country_code", sa.String(), nullable=True),
        sa.Column("city", sa.String(), nullable=True),
        sa.Column(
            "languages",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'[]'"),
            nullable=False,
        ),
        sa.Column("resource_language", sa.String(), nullable=True),
        sa.Column(
            "interests",
            postgresql.ARRAY(sa.String()),
            server_default=sa.text("'{}'"),
            nullable=False,
        ),
        sa.Column(
            "study_styles",
            postgresql.ARRAY(sa.String()),
            server_default=sa.text("'{}'"),
            nullable=False,
        ),
        sa.Column("meeting_preference", sa.String(), nullable=True),
        sa.Column(
            "only_shared_language", sa.Boolean(), server_default=sa.text("false"), nullable=False
        ),
        sa.Column(
            "show_in_communities", sa.Boolean(), server_default=sa.text("true"), nullable=False
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "country_code ~ '^[A-Z]{2}$'", name=op.f("ck_learner_profiles_country_code")
        ),
        sa.CheckConstraint(
            "jsonb_typeof(languages) = 'array'", name=op.f("ck_learner_profiles_languages")
        ),
        sa.CheckConstraint(
            "meeting_preference IN ('online', 'in_person')",
            name=op.f("ck_learner_profiles_meeting_preference"),
        ),
        sa.CheckConstraint("semester BETWEEN 1 AND 12", name=op.f("ck_learner_profiles_semester")),
        sa.ForeignKeyConstraint(
            ["institution_id"],
            ["institutions.id"],
            name=op.f("fk_learner_profiles_institution_id"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name=op.f("fk_learner_profiles_user_id"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("user_id", name=op.f("pk_learner_profiles")),
    )
    op.create_index(
        op.f("ix_learner_profiles_country_code_city"),
        "learner_profiles",
        ["country_code", "city"],
        unique=False,
    )
    op.create_index(
        op.f("ix_learner_profiles_institution_id_department"),
        "learner_profiles",
        ["institution_id", "department"],
        unique=False,
    )
    op.add_column(
        "member_skills",
        sa.Column("study_together", sa.Boolean(), server_default=sa.text("false"), nullable=False),
    )
    op.add_column("memberships", sa.Column("preferred_relationship", sa.String(), nullable=True))
    op.add_column("users", sa.Column("portrait", sa.String(), nullable=True))
    op.create_check_constraint(
        op.f("ck_member_skills_study_together"),
        "member_skills",
        "direction = 'learn' OR NOT study_together",
    )
    op.create_check_constraint(
        op.f("ck_memberships_preferred_relationship"),
        "memberships",
        "preferred_relationship IN ('mentor', 'together', 'exchange')",
    )


def downgrade() -> None:
    op.drop_column("users", "portrait")
    op.drop_column("memberships", "preferred_relationship")
    op.drop_column("member_skills", "study_together")
    op.drop_index(
        op.f("ix_learner_profiles_institution_id_department"), table_name="learner_profiles"
    )
    op.drop_index(op.f("ix_learner_profiles_country_code_city"), table_name="learner_profiles")
    op.drop_table("learner_profiles")
    op.drop_index("uq_institutions_name", table_name="institutions")
    op.drop_table("institutions")
