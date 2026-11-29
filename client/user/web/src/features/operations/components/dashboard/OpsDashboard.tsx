"use client";

import {
  AlertTriangle, CircleCheck, Rocket, CirclePlay, ClipboardList, Package, Percent, ShieldCheck, Timer,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Button, DataTable, EmptyState, ErrorState, PageHeader, type ColumnDef } from "@/components/ui";
import type { Schemas } from "@/core/api/types";
import { describeError } from "@/core/api/error-messages";
import { monthKey, monthLabel } from "@/core/dates";
import { formatQty, sum } from "@/core/money";
import { Can } from "@/core/permissions/Can";
import { useOpsDashboard } from "../../api/iso";
import { useRuns } from "../../api/runs";
import { useOpsPath } from "../../paths";
import { MonthYearPicker, OpsKpi, OpsPage, OpsPanel } from "../shared/OpsLayout";
import { Progress } from "../shared/Progress";
import { RunStatusCell } from "../shared/RunStatusCell";
import { ToolsExpiryPanel } from "../tools/ToolsExpiry";

type Run = Schemas["RunSummary"];
type RunStatus = Schemas["RunStatus"];

const yieldOf = (accepted: string, rejected: string) => {
  const a = Number(accepted), r = Number(rejected);
  return a + r > 0 ? (a / (a + r)) * 100 : null;
};

/** /operations — runs for the chosen month, tools expiry, and a KPI rail. */
export function OpsDashboard() {
  const p = useOpsPath();
  const router = useRouter();
  const [month, setMonth] = useState(monthKey(new Date()));
  const runs = useRuns({ period_month: month, limit: 200, offset: 0 });
  const dash = useOpsDashboard();
  const list = runs.data?.items;

  const k = useMemo(() => {
    const rs = list ?? [];
    const by = (s: RunStatus) => rs.filter((r) => r.status === s).length;
    const live = rs.filter((r) => r.status !== "CANCELLED");
    const accepted = sum(live.map((r) => r.accepted_qty));
    const rejected = sum(live.map((r) => r.rejected_qty));
    return {
      active: by("IN_PROGRESS"), hold: by("QC_HOLD"), completed: by("COMPLETED"), planned: by("PLANNED"),
      accepted, rejected, yield: yieldOf(accepted, rejected), plannedQty: sum(live.map((r) => r.planned_qty)),
    };
  }, [list]);

  const columns = useMemo<ColumnDef<Run, unknown>[]>(() => [
    {
      header: "Run", accessorKey: "run_title",
      cell: ({ row }) => (
        <span className="flex min-w-0 flex-col">
          <span className="truncate font-semibold text-fg">{row.original.run_title}</span>
          <span className="truncate text-xs text-fg-muted">{row.original.stock_item_name ?? "Standalone"}</span>
        </span>
      ),
    },
    { header: "Workflow", cell: ({ row }) => <span className="whitespace-nowrap">{row.original.workflow_name}</span> },
    { header: "Current step", cell: ({ row }) => <span className="line-clamp-1">{row.original.current_step_names.join(", ") || "—"}</span> },
    { header: "Progress", cell: ({ row }) => <Progress className="w-28" value={Number(row.original.progress_pct)} label={`${row.original.run_title} progress`} /> },
    { header: "Planned", accessorFn: (r) => Number(r.planned_qty), cell: ({ row }) => formatQty(row.original.planned_qty), meta: { align: "right" } },
    { header: "Accepted", accessorFn: (r) => Number(r.accepted_qty), cell: ({ row }) => formatQty(row.original.accepted_qty), meta: { align: "right" } },
    { header: "Yield", cell: ({ row }) => (row.original.yield_pct ? `${formatQty(row.original.yield_pct, 1)}%` : "—"), meta: { align: "right" } },
    { id: "status", header: "Status", accessorKey: "status", cell: ({ row }) => <RunStatusCell status={row.original.status} />, meta: { sticky: "right", align: "center" } },
  ], []);

  const launch = (
    <Can permission="operations.runs_execution" level="WRITE">
      <Button asChild variant="primary"><Link href={p("/runs/new")}><Rocket /> Create run</Link></Button>
    </Can>
  );

  const d = dash.data;
  const n = (v: number | string | undefined) => (runs.isPending ? "…" : v);
  return (
    <OpsPage
      header={<PageHeader crumbs={[{ label: "Operations" }, { label: "Overview" }]} title="Operations overview" description={`Production and quality for ${monthLabel(month)}`} />}
      kpis={
        <>
          <OpsKpi label="Active runs" value={n(k.active)} icon={CirclePlay} tone="sky" hint={k.hold ? `${k.hold} on QC hold` : "Running now"} />
          <OpsKpi label="Completed runs" value={n(k.completed)} icon={CircleCheck} tone="success" hint={`Closed in ${monthLabel(month)}`} />
          <OpsKpi label="Planned runs" value={n(k.planned)} icon={ClipboardList} tone="indigo" hint="Not started yet" />
          <OpsKpi label="Output accepted" value={n(formatQty(k.accepted, 2))} icon={Package} tone="teal" hint={`of ${formatQty(k.plannedQty, 2)} planned`} />
          <OpsKpi label="First-pass yield" value={n(k.yield === null ? "—" : `${k.yield.toFixed(1)}%`)} icon={Percent} tone="violet" hint={`${formatQty(k.rejected, 2)} rejected`} />
          <OpsKpi label="On QC hold" value={n(k.hold)} icon={Timer} tone={k.hold ? "warning" : "gray"} hint="Waiting on a QC decision" />
          <OpsKpi label="Open NCRs" value={d ? d.open_ncrs.length : "…"} icon={AlertTriangle} tone={d?.open_ncrs.length ? "danger" : "success"} hint="Non-conformances to close" href={p("/iso-compliance?tab=ncr")} />
          <OpsKpi label="ISO readiness" value={d ? `${formatQty(d.readiness_pct, 0)}%` : "…"} icon={ShieldCheck} tone="indigo" hint="Compliant clauses" href={p("/iso-compliance")} />
        </>
      }
    >
      <OpsPanel
        icon={CirclePlay}
        tone="sky"
        title="Active runs"
        description={runs.data ? `${runs.data.total} run${runs.data.total === 1 ? "" : "s"} in ${monthLabel(month)}` : undefined}
        className="max-lg:min-h-[420px] lg:min-h-[240px] lg:flex-1"
        actions={<><MonthYearPicker value={month} onChange={setMonth} />{launch}</>}
      >
        {runs.isError ? <ErrorState message={describeError(runs.error)} onRetry={() => void runs.refetch()} /> : (
          <DataTable
            scroll
            aria-label={`Runs in ${monthLabel(month)}`}
            columns={columns}
            data={list}
            loading={runs.isPending}
            minWidth={820}
            pageSize={200}
            getRowId={(r) => r.id}
            onRowClick={(r) => router.push(p(`/runs/${r.id}`))}
            empty={<EmptyState icon={CirclePlay} tone="indigo" title={`No runs in ${monthLabel(month)}`} description="A run is one workflow executed for one month." action={launch} />}
          />
        )}
      </OpsPanel>
      <ToolsExpiryPanel />
    </OpsPage>
  );
}
