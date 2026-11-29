"""Workflow revisions: v1r1-style edits of published versions, one live version per item, auto names.

Revision ID: 0007_workflow_revisions
Revises: 0006_item_unit_price
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0007_workflow_revisions"
down_revision: str | None = "0006_item_unit_price"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

OLD_UQ = "uq_workflow_templates_org_id_template_key_version"
NEW_UQ = "uq_workflow_templates_org_id_template_key_version_revision"


def upgrade() -> None:
    op.add_column("workflow_templates", sa.Column("revision", sa.Integer(), nullable=False, server_default=sa.text("0")))
    op.drop_constraint(OLD_UQ, "workflow_templates", type_="unique")
    op.create_unique_constraint(NEW_UQ, "workflow_templates", ["org_id", "template_key", "version", "revision"])
    # Names are now derived from the version number.
    op.execute("UPDATE workflow_templates SET name = 'v' || version")
    # Only the most recently published version per item (or per family when unlinked) stays live.
    op.execute("""
        UPDATE workflow_templates w SET status = 'ARCHIVED', is_published = false
        FROM (
            SELECT id, row_number() OVER (
                PARTITION BY org_id, COALESCE(stock_item_id, template_key) ORDER BY published_at DESC NULLS LAST, version DESC
            ) AS rn
            FROM workflow_templates WHERE status = 'PUBLISHED'
        ) r
        WHERE w.id = r.id AND r.rn > 1
    """)


def downgrade() -> None:
    op.drop_constraint(NEW_UQ, "workflow_templates", type_="unique")
    op.execute("DELETE FROM workflow_templates WHERE revision > 0 AND id NOT IN (SELECT workflow_template_id FROM period_runs)")
    op.create_unique_constraint(OLD_UQ, "workflow_templates", ["org_id", "template_key", "version"])
    op.drop_column("workflow_templates", "revision")
