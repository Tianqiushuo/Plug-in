"""publish_tasks for SyncCaster bridge dispatch

Revision ID: 0006
Revises: 0005
Create Date: 2026-05-07
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0006"
down_revision: Union[str, Sequence[str], None] = "0005"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "publish_tasks",
        sa.Column("id", sa.BigInteger(), autoincrement=True, nullable=False),
        sa.Column("article_id", sa.BigInteger(), nullable=False),
        sa.Column("reviewer_user_id", sa.BigInteger(), nullable=True),
        sa.Column("platform_codes_json", sa.Text(), nullable=False),
        sa.Column("agent_post_id", sa.String(length=192), nullable=True),
        sa.Column("agent_job_id", sa.String(length=192), nullable=True),
        sa.Column("task_state", sa.String(length=48), nullable=False),
        sa.Column("error_message", sa.Text(), nullable=True),
        sa.Column("result_summary", sa.Text(), nullable=True),
        sa.Column("results_json", sa.Text(), nullable=True),
        sa.Column("bridge_version", sa.String(length=64), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["article_id"], ["articles.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["reviewer_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_publish_tasks_article_id"), "publish_tasks", ["article_id"], unique=False)
    op.create_index(op.f("ix_publish_tasks_reviewer_user_id"), "publish_tasks", ["reviewer_user_id"], unique=False)
    op.create_index(op.f("ix_publish_tasks_agent_job_id"), "publish_tasks", ["agent_job_id"], unique=False)
    op.create_index(op.f("ix_publish_tasks_task_state"), "publish_tasks", ["task_state"], unique=False)


def downgrade() -> None:
    op.drop_index(op.f("ix_publish_tasks_task_state"), table_name="publish_tasks")
    op.drop_index(op.f("ix_publish_tasks_agent_job_id"), table_name="publish_tasks")
    op.drop_index(op.f("ix_publish_tasks_reviewer_user_id"), table_name="publish_tasks")
    op.drop_index(op.f("ix_publish_tasks_article_id"), table_name="publish_tasks")
    op.drop_table("publish_tasks")
