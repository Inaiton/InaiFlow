"""Workflow templates, one family per item.

New workflows are versions v1, v2, ... (one draft per item; drafts are edited in place and can be deleted).
Publishing a draft, or editing a published version (which makes v1r1, v1r2, ... live at once), leaves exactly one
live version per item: the newest published one. Copies across items are deep copies; nothing links back.
"""

from __future__ import annotations

import copy
import uuid
from typing import Any

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import write_audit
from app.core.context import TenantContext
from app.core.errors import (
    InvalidStateError,
    NotFoundError,
    WorkflowInvalidError,
    WorkflowPublishedError,
)
from app.modules.operations import graph as g
from app.modules.operations.common import get_workflow, item_names, now, user_names
from app.modules.operations.models import PeriodRun, WorkflowTemplate
from app.modules.operations.schemas import (
    LibraryTemplateOut,
    ValidationIssue,
    WorkflowIn,
    WorkflowOut,
    WorkflowReviseIn,
    WorkflowSummary,
    WorkflowUpdateIn,
    WorkflowValidationOut,
)
from app.modules.platform.interface import get_config, list_configs

ACTIVE_RUN_STATES = ("PLANNED", "IN_PROGRESS", "QC_HOLD")
EMPTY_GRAPH: dict[str, Any] = {"nodes": [], "edges": []}


def _graph_json(model: Any) -> dict[str, Any]:
    return model.model_dump(mode="json", exclude_none=False) if model is not None else copy.deepcopy(EMPTY_GRAPH)


def label(w: WorkflowTemplate) -> str:
    return f"v{w.version}r{w.revision}" if w.revision else f"v{w.version}"


async def _active_runs(db: AsyncSession, ids: list[uuid.UUID]) -> dict[uuid.UUID, int]:
    if not ids:
        return {}
    rows = await db.execute(
        select(PeriodRun.workflow_template_id, func.count())
        .where(PeriodRun.workflow_template_id.in_(ids), PeriodRun.status.in_(ACTIVE_RUN_STATES))
        .group_by(PeriodRun.workflow_template_id)
    )
    return dict(rows.all())


async def _summaries(db: AsyncSession, ctx: TenantContext, wfs: list[WorkflowTemplate]) -> list[dict[str, Any]]:
    counts = await _active_runs(db, [w.id for w in wfs])
    names = await item_names(db, ctx, [w.stock_item_id for w in wfs])
    return [
        {"id": w.id, "template_key": w.template_key, "name": w.name, "description": w.description,
         "version": w.version, "revision": w.revision, "label": label(w), "is_live": w.status == "PUBLISHED",
         "status": w.status, "stock_item_id": w.stock_item_id,
         "stock_item_name": names.get(w.stock_item_id) if w.stock_item_id else None,
         "iso_clause_ref": w.iso_clause_ref, "node_count": len(g.nodes_of(w.graph_definition)),
         "active_run_count": counts.get(w.id, 0), "published_at": w.published_at, "created_at": w.created_at}
        for w in wfs
    ]  # fmt: skip


async def workflow_out(db: AsyncSession, ctx: TenantContext, wf: WorkflowTemplate) -> WorkflowOut:
    await db.refresh(wf)
    base = (await _summaries(db, ctx, [wf]))[0]
    names = await user_names(db, [wf.created_by])
    return WorkflowOut(**base, graph_definition=wf.graph_definition, created_by_name=names.get(wf.created_by, ""))


def _issues(items: list[g.Issue]) -> list[ValidationIssue]:
    return [ValidationIssue(node_id=i.node_id, edge_id=i.edge_id, message=i.message) for i in items]


def validation_out(graph: dict[str, Any]) -> WorkflowValidationOut:
    res = g.validate_graph(graph)
    return WorkflowValidationOut(valid=res.valid, errors=_issues(res.errors), warnings=_issues(res.warnings))


def _assert_valid(graph: dict[str, Any]) -> None:
    res = validation_out(graph)
    if not res.valid:
        raise WorkflowInvalidError(details={"errors": [i.model_dump() for i in res.errors]})


async def _check_item(db: AsyncSession, ctx: TenantContext, item_id: uuid.UUID) -> None:
    if not await item_names(db, ctx, [item_id]):
        raise NotFoundError("Stock item not found")


async def _family(db: AsyncSession, ctx: TenantContext, wf: WorkflowTemplate) -> list[WorkflowTemplate]:
    """Every version and revision of one item's workflow (legacy unlinked rows: their template family)."""
    col, val = (
        (WorkflowTemplate.stock_item_id, wf.stock_item_id) if wf.stock_item_id
        else (WorkflowTemplate.template_key, wf.template_key)
    )  # fmt: skip
    return list((await db.execute(select(WorkflowTemplate).where(WorkflowTemplate.org_id == ctx.org_id, col == val))).scalars())


def _order(wfs: list[WorkflowTemplate]) -> list[WorkflowTemplate]:
    """Drafts first, then newest first."""
    return sorted(wfs, key=lambda w: (w.status != "DRAFT", -w.created_at.timestamp(), -w.version, -w.revision))


def _go_live(family: list[WorkflowTemplate], wf: WorkflowTemplate) -> None:
    """Make ``wf`` the only live version of its item."""
    for other in family:
        if other.id != wf.id and other.status == "PUBLISHED":
            other.status, other.is_published, other.updated_at = "ARCHIVED", False, now()
    wf.status, wf.is_published, wf.published_at, wf.updated_at = "PUBLISHED", True, now(), now()


async def list_library(db: AsyncSession) -> list[LibraryTemplateOut]:
    return [LibraryTemplateOut(key=k, name=p["name"], description=p.get("description") or "",
                               iso_clause_ref=p.get("iso_clause_ref"), graph_definition=p["graph_definition"])
            for k, p in await list_configs(db, "ISO_WORKFLOW_TEMPLATES")]  # fmt: skip


async def list_workflows(
    db: AsyncSession, ctx: TenantContext, q: str | None, stock_item_id: uuid.UUID | None, all_versions: bool
) -> list[WorkflowSummary]:
    stmt = select(WorkflowTemplate).where(WorkflowTemplate.org_id == ctx.org_id)
    if q:
        like = f"%{q.strip()}%"
        stmt = stmt.where(or_(WorkflowTemplate.name.ilike(like), WorkflowTemplate.description.ilike(like)))
    if stock_item_id:
        stmt = stmt.where(WorkflowTemplate.stock_item_id == stock_item_id)
    wfs = _order(list((await db.execute(stmt)).scalars()))
    if not all_versions:  # one row per item: its live version, else its newest
        pick: dict[Any, WorkflowTemplate] = {}
        for w in wfs:
            k = w.stock_item_id or w.template_key
            if k not in pick or (w.status == "PUBLISHED" and pick[k].status != "PUBLISHED"):
                pick[k] = w
        wfs = [w for w in wfs if pick.get(w.stock_item_id or w.template_key) is w]
    return [WorkflowSummary(**s) for s in await _summaries(db, ctx, wfs)]


async def create_workflow(db: AsyncSession, ctx: TenantContext, body: WorkflowIn) -> WorkflowOut:
    await _check_item(db, ctx, body.stock_item_id)
    graph = _graph_json(body.graph_definition)
    description, clause = body.description, body.iso_clause_ref
    if body.copy_from_workflow_id:  # deep copy from any item's version; no link is kept
        src = await get_workflow(db, ctx, body.copy_from_workflow_id)
        graph = copy.deepcopy(src.graph_definition)
        description = description if description is not None else src.description
        clause = clause if clause is not None else src.iso_clause_ref
    elif body.from_library_key:
        try:
            tpl = await get_config(db, "ISO_WORKFLOW_TEMPLATES", body.from_library_key)
        except NotFoundError:
            raise NotFoundError("Library template not found") from None
        graph = copy.deepcopy(tpl["graph_definition"])
        description = description if description is not None else tpl.get("description")
        clause = clause if clause is not None else tpl.get("iso_clause_ref")
    family = list((await db.execute(select(WorkflowTemplate).where(
        WorkflowTemplate.org_id == ctx.org_id, WorkflowTemplate.stock_item_id == body.stock_item_id))).scalars())  # fmt: skip
    if any(w.status == "DRAFT" for w in family):
        raise InvalidStateError("This item already has a draft; publish or delete it first")
    version = max((w.version for w in family), default=0) + 1
    key = family[0].template_key if family else uuid.uuid4()
    wf = WorkflowTemplate(org_id=ctx.org_id, template_key=key, name=f"v{version}", description=description,
                          stock_item_id=body.stock_item_id, iso_clause_ref=clause, version=version, revision=0,
                          status="DRAFT", is_published=False, graph_definition=graph, created_by=ctx.user_id)  # fmt: skip
    db.add(wf)
    await db.flush()
    copied = str(body.copy_from_workflow_id) if body.copy_from_workflow_id else None
    await write_audit(db, ctx, "OPERATIONS", "CREATE", "workflow_template", wf.id,
                      after={**wf.to_dict(), "copied_from": copied})  # fmt: skip
    return await workflow_out(db, ctx, wf)


async def get_workflow_out(db: AsyncSession, ctx: TenantContext, wid: uuid.UUID) -> WorkflowOut:
    return await workflow_out(db, ctx, await get_workflow(db, ctx, wid))


def _assert_draft(wf: WorkflowTemplate) -> None:
    if wf.status != "DRAFT":
        raise WorkflowPublishedError("Published versions are frozen; save your edit as a new revision")


async def update_workflow(db: AsyncSession, ctx: TenantContext, wid: uuid.UUID, body: WorkflowUpdateIn) -> WorkflowOut:
    wf = await get_workflow(db, ctx, wid)
    _assert_draft(wf)
    before = wf.to_dict()
    fields = body.model_fields_set
    if "description" in fields:
        wf.description = body.description
    if "iso_clause_ref" in fields:
        wf.iso_clause_ref = body.iso_clause_ref
    if "graph_definition" in fields and body.graph_definition is not None:
        wf.graph_definition = _graph_json(body.graph_definition)
    wf.updated_at = now()
    await db.flush()
    await write_audit(db, ctx, "OPERATIONS", "UPDATE", "workflow_template", wf.id, before=before,
                      after=wf.to_dict(), changed_only=True)  # fmt: skip
    return await workflow_out(db, ctx, wf)


async def delete_workflow(db: AsyncSession, ctx: TenantContext, wid: uuid.UUID) -> None:
    wf = await get_workflow(db, ctx, wid)
    _assert_draft(wf)
    used = (await db.execute(select(PeriodRun.id).where(PeriodRun.workflow_template_id == wf.id).limit(1))).first()
    if used:
        raise InvalidStateError("This workflow version is used by runs")
    before = wf.to_dict()
    await db.delete(wf)
    await db.flush()
    await write_audit(db, ctx, "OPERATIONS", "DELETE", "workflow_template", wid, before=before)


async def validate_workflow(db: AsyncSession, ctx: TenantContext, wid: uuid.UUID) -> WorkflowValidationOut:
    return validation_out((await get_workflow(db, ctx, wid)).graph_definition)


async def publish_workflow(db: AsyncSession, ctx: TenantContext, wid: uuid.UUID) -> WorkflowOut:
    wf = await get_workflow(db, ctx, wid)
    _assert_draft(wf)
    _assert_valid(wf.graph_definition)
    _go_live(await _family(db, ctx, wf), wf)
    await db.flush()
    await write_audit(db, ctx, "OPERATIONS", "APPROVE", "workflow_template", wf.id,
                      after={"status": "PUBLISHED", "label": label(wf)})  # fmt: skip
    return await workflow_out(db, ctx, wf)


async def revise_workflow(db: AsyncSession, ctx: TenantContext, wid: uuid.UUID, body: WorkflowReviseIn) -> WorkflowOut:
    """Edit of a published version: saved as its next revision (v1 -> v1r1 -> v1r2) and live at once."""
    src = await get_workflow(db, ctx, wid)
    if src.status == "DRAFT":
        raise InvalidStateError("Drafts are edited in place")
    graph = _graph_json(body.graph_definition)
    _assert_valid(graph)
    family = await _family(db, ctx, src)
    rev = max(w.revision for w in family if w.template_key == src.template_key and w.version == src.version) + 1
    wf = WorkflowTemplate(org_id=ctx.org_id, template_key=src.template_key, name=f"v{src.version}r{rev}",
                          description=src.description, stock_item_id=src.stock_item_id,
                          iso_clause_ref=src.iso_clause_ref, version=src.version, revision=rev, status="DRAFT",
                          is_published=False, graph_definition=graph, created_by=ctx.user_id)  # fmt: skip
    db.add(wf)
    await db.flush()
    _go_live(family, wf)
    await db.flush()
    await write_audit(db, ctx, "OPERATIONS", "CREATE", "workflow_template", wf.id,
                      after={"label": label(wf), "revised_from": str(src.id), "status": "PUBLISHED"})  # fmt: skip
    return await workflow_out(db, ctx, wf)


async def list_versions(db: AsyncSession, ctx: TenantContext, wid: uuid.UUID) -> list[WorkflowSummary]:
    wfs = await _family(db, ctx, await get_workflow(db, ctx, wid))
    return [WorkflowSummary(**s) for s in await _summaries(db, ctx, _order(wfs))]
