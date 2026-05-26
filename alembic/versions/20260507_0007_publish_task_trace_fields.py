"""publish task trace source and request id

Revision ID: 0007
Revises: 0006
Create Date: 2026-05-07
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0007"
down_revision: Union[str, Sequence[str], None] = "0006"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("publish_tasks", sa.Column("client_request_id", sa.String(length=192), nullable=True))
    op.add_column("publish_tasks", sa.Column("trace_source", sa.String(length=32), nullable=True))
    op.create_index(
        op.f("ix_publish_tasks_client_request_id"),
        "publish_tasks",
        ["client_request_id"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index(op.f("ix_publish_tasks_client_request_id"), table_name="publish_tasks")
    op.drop_column("publish_tasks", "trace_source")
    op.drop_column("publish_tasks", "client_request_id")
