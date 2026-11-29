"""Stock items: unit price (required in the shared item form for Accounts and Operations).

Revision ID: 0006_item_unit_price
Revises: 0005_superadmin
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0006_item_unit_price"
down_revision: str | None = "0005_superadmin"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("stock_items", sa.Column("unit_price", sa.Numeric(18, 4), nullable=False, server_default=sa.text("0")))


def downgrade() -> None:
    op.drop_column("stock_items", "unit_price")
