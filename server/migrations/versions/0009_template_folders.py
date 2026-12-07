"""Templates can be filed in folders under a locked 'Templates' root (doc_folders.system_kind = TEMPLATES).

Revision ID: 0009_template_folders
Revises: 0008_workflow_single_family
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0009_template_folders"
down_revision: str | None = "0008_workflow_single_family"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("doc_templates", sa.Column("folder_id", sa.Uuid(), nullable=True))
    op.create_foreign_key("fk_doc_templates_folder_id", "doc_templates", "doc_folders", ["folder_id"], ["id"],
                          ondelete="SET NULL")  # fmt: skip
    op.create_index("ix_doc_templates_folder_id", "doc_templates", ["folder_id"])


def downgrade() -> None:
    op.drop_index("ix_doc_templates_folder_id", table_name="doc_templates")
    op.drop_constraint("fk_doc_templates_folder_id", "doc_templates", type_="foreignkey")
    op.drop_column("doc_templates", "folder_id")
