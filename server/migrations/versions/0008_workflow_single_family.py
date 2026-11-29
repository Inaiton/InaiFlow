"""Workflow families: one per item. Merge legacy families, renumber v1..vN by creation date, one draft per item.

Older extra drafts are kept (status ARCHIVED, i.e. superseded), never deleted. Run rows get the new version number.

Revision ID: 0008_workflow_single_family
Revises: 0007_workflow_revisions
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0008_workflow_single_family"
down_revision: str | None = "0007_workflow_revisions"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute("""
        WITH ranked AS (
            SELECT id,
                   first_value(template_key) OVER w AS key,
                   row_number() OVER w AS n
            FROM workflow_templates
            WHERE stock_item_id IS NOT NULL AND revision = 0
            WINDOW w AS (PARTITION BY org_id, stock_item_id ORDER BY created_at, version)
        )
        UPDATE workflow_templates t
        SET template_key = r.key, version = -r.n  -- negative first: avoids unique clashes mid-update
        FROM ranked r WHERE t.id = r.id
    """)
    op.execute("UPDATE workflow_templates SET version = -version, name = 'v' || -version WHERE version < 0")
    op.execute("""
        UPDATE workflow_templates t SET status = 'ARCHIVED'
        FROM (
            SELECT id, row_number() OVER (PARTITION BY org_id, stock_item_id ORDER BY created_at DESC) AS rn
            FROM workflow_templates WHERE status = 'DRAFT' AND stock_item_id IS NOT NULL
        ) d
        WHERE t.id = d.id AND d.rn > 1
    """)
    op.execute("""
        UPDATE period_runs p SET workflow_version = w.version
        FROM workflow_templates w WHERE w.id = p.workflow_template_id AND p.workflow_version <> w.version
    """)


def downgrade() -> None:
    pass  # data-only merge; the merged numbering stays valid under 0007
