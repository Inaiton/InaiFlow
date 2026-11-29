"use client";

import {
  CirclePlay, ExternalLink, GitBranch, Info, Package, Cog, Pencil, Plus, Ruler, SlidersHorizontal, Workflow,
} from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Badge, Button, DataTable, EmptyState, ErrorState, PageHeader, Skeleton, Tooltip, type ColumnDef } from "@/components/ui";
import type { Schemas } from "@/core/api/types";
import { describeError } from "@/core/api/error-messages";
import { formatDate } from "@/core/dates";
import { formatMoney, formatQty } from "@/core/money";
import { Can, useCan } from "@/core/permissions/Can";
import { readFields } from "@/features/accounts/public";
import { cn } from "@/lib/utils";
import { useItemRuns, useOpsItem } from "../../api/items";
import { useWorkflow, useWorkflows } from "../../api/workflows";
import { useOpsPath } from "../../paths";
import { OpsPanel } from "../shared/OpsLayout";
import { Progress } from "../shared/Progress";
import { RunStatusCell } from "../shared/RunStatusCell";
import { periodLabel } from "../shared/status";
import { ItemWizard } from "./ItemWizard";

const FlowCanvas = dynamic(() => import("../shared/FlowCanvas"), { ssr: false, loading: () => <Skeleton className="h-full w-full" /> });

type Run = Schemas["RunSummary"];
type Wf = Schemas["WorkflowSummary"];

/** Label/value row for the profile column. */
function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-line py-2 text-[13px] last:border-0">
      <dt className="flex-none text-fg-muted">{label}</dt>
      <dd className="m-0 min-w-0 truncate text-right font-medium text-fg">{children}</dd>
    </div>
  );
}

/** /operations/items/[id] — profile + runs, then workflow revisions with a live canvas preview. */
export function ItemDetail({ itemId }: { itemId: string }) {
  const p = useOpsPath();
  const router = useRouter();
  const item = useOpsItem(itemId);
  const runs = useItemRuns(itemId);
  const revisions = useWorkflows({ stock_item_id: itemId, all_versions: true });
  const [editing, setEditing] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const [details, setDetails] = useState(false);
  const canWorkflows = useCan("operations.workflows", "WRITE");

  // Server order: drafts first, then newest first. Default to the live version.
  const sorted = revisions.data ?? [];
  const selected: Wf | undefined = sorted.find((w) => w.id === picked) ?? sorted.find((w) => w.is_live) ?? sorted[0];
  const hasDraft = sorted.some((w) => w.status === "DRAFT");

  const runCols = useMemo<ColumnDef<Run, unknown>[]>(() => [
    { header: "Period", cell: ({ row }) => <span className="whitespace-nowrap">{periodLabel(row.original.period_month)}</span> },
    {
      header: "Run", accessorKey: "run_title",
      cell: ({ row }) => (
        <span className="flex min-w-0 flex-col">
          <span className="truncate font-semibold text-fg">{row.original.run_title}</span>
          <span className="truncate text-xs text-fg-muted">{row.original.workflow_name}</span>
        </span>
      ),
    },
    { header: "Progress", cell: ({ row }) => <Progress className="w-24" value={Number(row.original.progress_pct)} label={`${row.original.run_title} progress`} /> },
    { header: "Accepted", cell: ({ row }) => <span className="whitespace-nowrap">{formatQty(row.original.accepted_qty)} / {formatQty(row.original.planned_qty)}</span>, meta: { align: "right" } },
    { header: "Yield", cell: ({ row }) => (row.original.yield_pct ? `${formatQty(row.original.yield_pct, 1)}%` : "—"), meta: { align: "right" } },
    { header: "Unit cost", cell: ({ row }) => formatMoney(row.original.computed_unit_cost), meta: { align: "right" } },
    { id: "status", header: "Status", accessorKey: "status", cell: ({ row }) => <RunStatusCell status={row.original.status} />, meta: { sticky: "right", align: "center" } },
  ], []);

  if (item.isError) return <ErrorState message={describeError(item.error)} onRetry={() => void item.refetch()} />;
  if (!item.data) return <Skeleton className="h-96" />;
  const it = item.data;
  const isProcess = it.target_type === "STANDALONE_PROCESS";
  const specs = readFields(it.custom_fields);
  const specRows = [
    ...Object.entries(specs.values).filter(([k]) => !specs.defs.some((d) => d.key === k)).map(([k, v]) => [k.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase()).replace(/ min$/, ""), v, k === "cycle_time_min" ? "min" : undefined] as const),
    ...specs.defs.map((d) => [d.label, specs.values[d.key] ?? "", d.unit] as const),
  ].filter(([, v]) => v);
  const category = isProcess ? "Standalone process" : `Stock item${it.stock_group_name ? ` · ${it.stock_group_name}` : ""}`;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        crumbs={[{ label: "Operations", href: p() }, { label: "Items & processes", href: p("/items") }, { label: it.name }]}
        title={it.name}
        description={<span className="inline-flex items-center gap-1.5">{isProcess ? <Cog className="size-3.5" aria-hidden /> : <Package className="size-3.5" aria-hidden />}{category}</span>}
        actions={
          <>
            <Can permission="operations.items" level="WRITE">
              <Tooltip content={`Edit ${isProcess ? "process" : "item"}`}><Button size="icon" aria-label={`Edit ${isProcess ? "process" : "item"}`} className="size-10" onClick={() => setEditing(true)}><Pencil /></Button></Tooltip>
            </Can>
            <Can permission="operations.runs_execution" level="WRITE">
              <Tooltip content="Launch run"><Button asChild size="icon" variant="primary" className="size-10" aria-label="Launch run"><Link href={p(`/runs/new?item=${it.id}`)}><CirclePlay /></Link></Button></Tooltip>
            </Can>
          </>
        }
      />

      <div className="grid gap-4 lg:grid-cols-[minmax(300px,0.85fr)_minmax(0,1.6fr)]">
        <OpsPanel icon={isProcess ? Cog : Package} tone={isProcess ? "violet" : "sky"} title="Profile" description={it.sku_code ?? "No code"}>
          <section aria-label="Units and pricing" className="flex flex-col">
            <h3 className="m-0 mb-1 flex items-center gap-1.5 text-[12px] font-semibold tracking-[0.4px] text-fg-muted uppercase"><Ruler className="size-3.5" aria-hidden /> Units & price</h3>
            <dl className="m-0">
              <Row label="Unit price">{formatMoney(it.unit_price)} / {it.uom_primary}</Row>
              <Row label="Primary unit">{it.uom_primary}</Row>
              {it.uom_alternate ? <Row label="Alternate unit">{it.uom_alternate} = {formatQty(it.uom_conversion_factor)} {it.uom_primary}</Row> : null}
              {!isProcess ? <Row label="In stock">{formatQty(it.closing_qty)} {it.uom_primary} · {formatMoney(it.closing_value)}</Row> : null}
              {!isProcess && it.reorder_level ? <Row label="Reorder level">{formatQty(it.reorder_level)} {it.uom_primary}</Row> : null}
              <Row label={isProcess ? "SAC · GST" : "HSN · GST"}>{it.hsn_sac_code ?? "—"} · {formatQty(it.gst_rate)}%</Row>
              {it.diagram_url ? (
                <Row label="Drawing"><a href={it.diagram_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1">Open <ExternalLink className="size-3" /></a></Row>
              ) : null}
            </dl>
          </section>
          <section aria-label="Specs" className="flex flex-col">
            <h3 className="m-0 mb-1 flex items-center gap-1.5 text-[12px] font-semibold tracking-[0.4px] text-fg-muted uppercase"><SlidersHorizontal className="size-3.5" aria-hidden /> Specs</h3>
            {specRows.length === 0 ? (
              <p className="m-0 py-2 text-[13px] text-fg-muted">No specs yet. <button type="button" className="text-link" onClick={() => setEditing(true)}>Add specs</button></p>
            ) : (
              <dl className="m-0">{specRows.map(([label, v, unit]) => <Row key={label} label={label}>{v}{unit ? ` ${unit}` : ""}</Row>)}</dl>
            )}
          </section>
        </OpsPanel>

        <OpsPanel icon={CirclePlay} tone="sky" title="Runs" description={runs.data ? `${runs.data.length} run${runs.data.length === 1 ? "" : "s"} · avg yield ${it.stats.avg_yield_pct ? `${formatQty(it.stats.avg_yield_pct, 1)}%` : "—"}` : undefined}
          className="max-lg:min-h-[360px] lg:h-[460px]">
          {runs.isError ? <ErrorState message={describeError(runs.error)} onRetry={() => void runs.refetch()} /> : (
            <DataTable scroll aria-label="Runs for this item" columns={runCols} data={runs.data} loading={runs.isPending} minWidth={720} pageSize={500}
              getRowId={(r) => r.id} onRowClick={(r) => router.push(p(`/runs/${r.id}`))}
              empty={<EmptyState icon={CirclePlay} tone="indigo" title="No runs yet" description="Launch a run to start tracking yield and unit cost." />} />
          )}
        </OpsPanel>
      </div>

      <OpsPanel
        icon={Workflow}
        tone="indigo"
        title="Workflow management"
        description={revisions.data ? `${revisions.data.length} version${revisions.data.length === 1 ? "" : "s"} · only one is live` : undefined}
        actions={canWorkflows ? (
          <>
            {hasDraft ? (
              <Tooltip content="Publish or delete the current draft first"><span><Button variant="primary" disabled><Plus /> New workflow</Button></span></Tooltip>
            ) : <Button asChild variant="primary"><Link href={p(`/workflows/new?item=${it.id}`)}><Plus /> New workflow</Link></Button>}
          </>
        ) : undefined}
      >
        {revisions.isError ? <ErrorState message={describeError(revisions.error)} onRetry={() => void revisions.refetch()} /> : !revisions.data ? <Skeleton className="h-80" /> : sorted.length === 0 ? (
          <EmptyState icon={Workflow} tone="indigo" title="No workflow yet" description="Pick an ISO template or start from a blank canvas — the steps and QC gates this item goes through."
            action={canWorkflows ? <Button asChild variant="primary"><Link href={p(`/workflows/new?item=${it.id}`)}><Plus /> Create workflow</Link></Button> : undefined} />
        ) : (
          <div className="grid gap-4 lg:grid-cols-[280px_minmax(0,1fr)]">
            <ul aria-label="Revisions" className="m-0 flex list-none gap-2 overflow-x-auto p-0 pb-1 lg:max-h-[560px] lg:flex-col lg:overflow-x-visible lg:overflow-y-auto lg:pr-1 lg:pb-0">
              {sorted.map((w) => {
                const on = w.id === selected?.id;
                return (
                  <li key={w.id} className="flex-none max-lg:w-60">
                    <button type="button" aria-pressed={on} onClick={() => { setPicked(w.id); setDetails(false); }}
                      className={cn("flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors", on ? "border-primary bg-primary-tint" : "border-line hover:border-line-strong")}>
                      <span className={cn("tabular grid size-9 flex-none place-items-center rounded-lg text-[12.5px] font-bold", on ? "bg-primary text-white" : "bg-subtle text-fg")}>{w.label}</span>
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate text-[13px] font-semibold text-fg">{w.revision ? `Edit ${w.revision} of v${w.version}` : `Version ${w.version}`}</span>
                        <span className="truncate text-[11.5px] text-fg-muted">{w.status === "DRAFT" ? `Draft · ${formatDate(w.created_at)}` : w.published_at ? `Published ${formatDate(w.published_at)}` : `Unpublished · ${formatDate(w.created_at)}`}</span>
                      </span>
                      <Badge tone={w.is_live ? "success" : w.status === "DRAFT" ? "indigo" : "gray"}>{w.is_live ? "Live" : w.status === "DRAFT" ? "Draft" : "Old"}</Badge>
                    </button>
                  </li>
                );
              })}
            </ul>
            {selected ? <WorkflowPreview key={selected.id} wf={selected} details={details} onToggleDetails={() => setDetails((d) => !d)} /> : null}
          </div>
        )}
      </OpsPanel>

      {editing ? <ItemWizard kind={isProcess ? "process" : "item"} item={it} open onOpenChange={(o) => !o && setEditing(false)} /> : null}
    </div>
  );
}

/** Read-only canvas of the picked revision with edit + details. */
function WorkflowPreview({ wf, details, onToggleDetails }: { wf: Wf; details: boolean; onToggleDetails: () => void }) {
  const p = useOpsPath();
  const full = useWorkflow(wf.id);
  const published = wf.status !== "DRAFT";
  return (
    <div className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-line">
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-3.5 py-2.5">
        <GitBranch className="size-4 text-fg" aria-hidden />
        <span className="min-w-0 flex-1 truncate text-[13.5px] font-semibold text-fg">{wf.label}{wf.is_live ? " · live" : ""}</span>
        <Button variant={details ? "secondary" : "ghost"} aria-expanded={details} onClick={onToggleDetails}><Info /> Details</Button>
        <Tooltip content={published ? `Edit — saves as a new revision of v${wf.version}` : "Edit draft"}>
          <Button asChild size="icon" variant="primary" className="size-10" aria-label={`Edit ${wf.label}`}>
            <Link href={p(`/workflows/${wf.id}`)}><Pencil /></Link>
          </Button>
        </Tooltip>
      </div>
      {details ? (
        <dl className="m-0 grid animate-fade-in grid-cols-2 gap-x-4 gap-y-2 border-b border-line bg-canvas px-3.5 py-3 text-[12.5px] sm:grid-cols-4">
          {[
            ["Status", wf.is_live ? "Live" : wf.status === "DRAFT" ? "Draft" : "Superseded"],
            ["Steps", String(wf.node_count)],
            ["ISO clause", wf.iso_clause_ref ?? "Not mapped"],
            ["Active runs", String(wf.active_run_count)],
            ["Created", formatDate(wf.created_at)],
            ["Published", wf.published_at ? formatDate(wf.published_at) : "—"],
            ["Template", wf.template_key ?? "Blank"],
            ["By", full.data?.created_by_name ?? "—"],
          ].map(([k, v]) => (
            <div key={k} className="flex flex-col"><dt className="text-fg-muted">{k}</dt><dd className="m-0 truncate font-medium text-fg">{v}</dd></div>
          ))}
          {wf.description ? <p className="col-span-full m-0 text-fg-2">{wf.description}</p> : null}
        </dl>
      ) : null}
      <div className="relative h-[380px] bg-canvas sm:h-[460px] lg:h-[520px]">
        {full.isError ? <ErrorState message={describeError(full.error)} onRetry={() => void full.refetch()} className="m-4" /> : full.data ? (
          <FlowCanvas graph={full.data.graph_definition} readOnly />
        ) : <Skeleton className="h-full w-full rounded-none" />}
      </div>
    </div>
  );
}
