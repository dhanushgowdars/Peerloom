"""Videos that YouTube's API found, and what people save, finish or attach.

Revision: 0014
Follows: 0013
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0014"
down_revision = "0013"
branch_labels = None
depends_on = None

NOW = sa.text("now()")


def _time(name: str, *, nullable: bool = True) -> sa.Column[object]:
    return sa.Column(name, sa.DateTime(timezone=True), nullable=nullable)


def upgrade() -> None:
    op.create_table(
        "videos",
        sa.Column("kind", sa.String(), nullable=False),
        sa.Column("youtube_id", sa.String(), nullable=False),
        sa.Column("title", sa.String(), nullable=True),
        sa.Column("channel", sa.String(), nullable=True),
        sa.Column("thumbnail_url", sa.String(), nullable=True),
        _time("published_at"),
        sa.Column("seconds", sa.Integer(), nullable=True),
        sa.Column("videos_inside", sa.Integer(), nullable=True),
        sa.Column("language", sa.String(), nullable=True),
        _time("read_at"),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=NOW, nullable=False),
        sa.CheckConstraint("kind IN ('video', 'playlist')", name=op.f("ck_videos_kind")),
        sa.CheckConstraint(
            "youtube_id ~ '^[A-Za-z0-9_-]{5,64}$'", name=op.f("ck_videos_youtube_id")
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_videos")),
        sa.UniqueConstraint("kind", "youtube_id", name=op.f("uq_videos_kind_youtube_id")),
    )
    op.create_index(op.f("ix_videos_read_at"), "videos", ["read_at"])
    op.create_table(
        "video_searches",
        sa.Column("key_hash", sa.LargeBinary(), nullable=False),
        sa.Column("video_ids", postgresql.JSONB(), nullable=False),
        _time("read_at", nullable=False),
        sa.PrimaryKeyConstraint("key_hash", name=op.f("pk_video_searches")),
    )
    op.create_index(op.f("ix_video_searches_read_at"), "video_searches", ["read_at"])
    op.create_table(
        "video_marks",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("video_id", sa.Uuid(), nullable=False),
        _time("saved_at"),
        _time("finished_at"),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name=op.f("fk_video_marks_user_id"), ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["video_id"], ["videos.id"], name=op.f("fk_video_marks_video_id"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("user_id", "video_id", name=op.f("pk_video_marks")),
    )
    op.create_table(
        "session_videos",
        sa.Column("session_id", sa.Uuid(), nullable=False),
        sa.Column("video_id", sa.Uuid(), nullable=False),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(
            ["session_id"],
            ["sessions.id"],
            name=op.f("fk_session_videos_session_id"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["video_id"],
            ["videos.id"],
            name=op.f("fk_session_videos_video_id"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("session_id", "video_id", name=op.f("pk_session_videos")),
    )


def downgrade() -> None:
    for table in ("session_videos", "video_marks", "video_searches", "videos"):
        op.drop_table(table)
