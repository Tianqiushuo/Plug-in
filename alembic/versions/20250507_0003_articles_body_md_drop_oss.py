"""articles / temp: body_md in DB, drop OSS columns if present

Revision ID: 0003
Revises: 0002
Create Date: 2025-05-07

"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect

revision: str = "0003"
down_revision: Union[str, Sequence[str], None] = "0002"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    insp = inspect(bind)

    cols = {c["name"] for c in insp.get_columns("articles")}
    if "body_md" not in cols:
        # MySQL (and MariaDB): TEXT cannot have DEFAULT; backfill then NOT NULL.
        op.add_column("articles", sa.Column("body_md", sa.Text(), nullable=True))
        op.execute(sa.text("UPDATE articles SET body_md = '' WHERE body_md IS NULL"))
        op.alter_column("articles", "body_md", existing_type=sa.Text(), nullable=False)
    for name in ("oss_bucket", "oss_object_key", "oss_etag"):
        if name in cols:
            op.drop_column("articles", name)

    if "article_upload_temp" in insp.get_table_names():
        tcols = {c["name"] for c in insp.get_columns("article_upload_temp")}
        if "body_md" not in tcols:
            op.add_column("article_upload_temp", sa.Column("body_md", sa.Text(), nullable=True))
            op.execute(sa.text("UPDATE article_upload_temp SET body_md = '' WHERE body_md IS NULL"))
            op.alter_column(
                "article_upload_temp",
                "body_md",
                existing_type=sa.Text(),
                nullable=False,
            )
        for name in ("oss_bucket", "oss_object_key"):
            if name in tcols:
                op.drop_column("article_upload_temp", name)


def downgrade() -> None:
    """未实现：正文已从 OSS 迁出，一般不回滚。"""
    pass
