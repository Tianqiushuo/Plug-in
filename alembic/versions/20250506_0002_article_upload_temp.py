"""article_upload_temp staging for AI pre-review (body in DB)

Revision ID: 0002
Revises: 0001
Create Date: 2025-05-06

"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect

revision: str = "0002"
down_revision: Union[str, Sequence[str], None] = "0001"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    insp = inspect(bind)
    if "article_upload_temp" in insp.get_table_names():
        return
    op.create_table(
        "article_upload_temp",
        sa.Column("id", sa.BigInteger(), sa.Identity(always=False), primary_key=True),
        sa.Column("upload_file_id", sa.String(length=64), nullable=False),
        sa.Column("body_md", sa.Text(), nullable=False),
        sa.Column("original_file_name", sa.String(length=512), nullable=False),
        sa.Column("title", sa.String(length=512), nullable=True),
        sa.Column("author_user_id", sa.BigInteger(), nullable=False),
        sa.Column("ai_pre_review", sa.Text(), nullable=False),
        sa.Column("ai_pre_review_status", sa.String(length=24), nullable=True),
        sa.Column("ai_pre_review_error", sa.Text(), nullable=True),
        sa.Column("ai_pre_review_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("article_id", sa.BigInteger(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("NOW()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("NOW()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["author_user_id"], ["users.id"]),
        sa.ForeignKeyConstraint(["article_id"], ["articles.id"], ondelete="SET NULL"),
        sa.UniqueConstraint("upload_file_id"),
        sa.UniqueConstraint("article_id"),
    )
    op.create_index(
        "ix_article_upload_temp_author_user_id",
        "article_upload_temp",
        ["author_user_id"],
    )


def downgrade() -> None:
    bind = op.get_bind()
    insp = inspect(bind)
    if "article_upload_temp" in insp.get_table_names():
        op.drop_index("ix_article_upload_temp_author_user_id", table_name="article_upload_temp")
        op.drop_table("article_upload_temp")
