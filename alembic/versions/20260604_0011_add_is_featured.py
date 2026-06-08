"""add_is_featured_to_articles

Revision ID: 20260604_0011_add_is_featured
Revises: 20260522_0010_platform_credentials_extended_fields
Create Date: 2026-06-04 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = '20260604_0011_add_is_featured'
down_revision: Union[str, None] = '20260522_0010_platform_credentials_extended_fields'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('articles', sa.Column('is_featured', sa.Boolean(), server_default='0', nullable=False))


def downgrade() -> None:
    op.drop_column('articles', 'is_featured')
