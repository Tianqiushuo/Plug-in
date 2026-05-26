"""add huangye88 platform row

Revision ID: 0009
Revises: 0008
Create Date: 2026-05-13
"""

from typing import Sequence, Union

from alembic import op

revision: str = "0009"
down_revision: Union[str, Sequence[str], None] = "0008"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute(
        "INSERT IGNORE INTO platforms (code, name_zh, sort_order, enabled) "
        "VALUES ('huangye88', '黄页88', 185, 1)"
    )


def downgrade() -> None:
    op.execute("DELETE FROM platforms WHERE code = 'huangye88'")
