"""add extended status fields to user platform credentials

Revision ID: 0010
Revises: 0009
Create Date: 2026-05-22

"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0010"
down_revision: Union[str, Sequence[str], None] = "0009"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("user_platform_credentials", sa.Column("nickname", sa.String(length=128), nullable=True))
    op.add_column("user_platform_credentials", sa.Column("avatar", sa.Text(), nullable=True))
    op.add_column("user_platform_credentials", sa.Column("is_enabled", sa.Boolean(), nullable=False, server_default="1"))
    op.add_column("user_platform_credentials", sa.Column("login_status", sa.String(length=16), nullable=True))
    op.add_column("user_platform_credentials", sa.Column("last_check_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("user_platform_credentials", sa.Column("cookie_expires_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("user_platform_credentials", sa.Column("last_error", sa.Text(), nullable=True))
    op.add_column("user_platform_credentials", sa.Column("is_default_publish", sa.Boolean(), nullable=False, server_default="0"))


def downgrade() -> None:
    op.drop_column("user_platform_credentials", "is_default_publish")
    op.drop_column("user_platform_credentials", "last_error")
    op.drop_column("user_platform_credentials", "cookie_expires_at")
    op.drop_column("user_platform_credentials", "last_check_at")
    op.drop_column("user_platform_credentials", "login_status")
    op.drop_column("user_platform_credentials", "is_enabled")
    op.drop_column("user_platform_credentials", "avatar")
    op.drop_column("user_platform_credentials", "nickname")
