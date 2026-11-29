"use client";

import { GitBranch } from "lucide-react";
import dynamic from "next/dynamic";
import { useCallback, useMemo, useState } from "react";
import { ErrorState, Hint, PageHeader, Segmented, Skeleton } from "@/components/ui";
import { describeError } from "@/core/api/error-messages";
import { formatDate } from "@/core/dates";
import { formatMoney, formatQty } from "@/core/money";
import { useCan } from "@/core/permissions/Can";
import { useRun } from "../../api/runs";
import { takenEdges } from "../../lib/graph";
import { stepLayout } from "../../lib/step-numbers";
import { useOpsPath } from "../../paths";
import { OpsPanel } from "../shared/OpsLayout";
import { RUN_LABEL, RunStatusBadge, periodLabel } from "../shared/status";
import { RunActions } from "./RunActions";
import { RunReports } from "./RunReports";
import { RunSideActions, RunSidePanel } from "./RunSidePanel";
import { StepCard } from "./StepCard";
import { StepFlow } from "./StepFlow";
import { StepLogTable } from "./StepLogTable";

const FlowCanvas = dynamic(() => import("../shared/FlowCanvas"), { ssr: false, loading: () => <Skeleton className="h-full w-full" /> });

type View = "flow" | "chart" | "table";

/** /operations/runs/[runId] — totals on top; left: step, reports, steps view; right: vouchers, KPIs, money. */
export function RunWorkspace({ runId }: { runId: string }) {
  const p = useOpsPath();
  const run = useRun(runId);
  const canMoney = useCan("operations.runs_accounting", "READ");
  const [picked, setPicked] = useState<string | null>(null);
  const [view, setView] = useState<View>("flow");
  const r = run.data;
  const graph = r?.graph_snapshot;
  const layout = useMemo(() => (graph ? stepLayout(graph) : { numbers: new Map<string, string>(), rows: [] }), [graph]);
  const taken = useMemo(() => (r ? takenEdges(r.graph_snapshot, r.steps) : new Map<string, string>()), [r]);
  const byNode = useMemo(() => new Map((r?.steps ?? []).map((s) => [s.node_id, s])), [r]);
  const decorate = useCallback((nodeId: string) => {
    const s = byNode.get(nodeId);
    if (!s) return {};
    const no = layout.numbers.get(nodeId);
    const counts = s.executed_at ? `${formatQty(s.input_qty)} in · ${formatQty(s.accepted_qty)} ok${s.rejected_qty !== "0" ? ` · ${formatQty(s.rejected_qty)} rej` : ""}` : s.status === "ACTIVE" ? `${formatQty(s.input_qty)} waiting` : undefined;
    return { status: s.status, detail: [no ? `#${no}` : null, counts].filter(Boolean).join(" · ") || undefined, locked: s.is_locked };
  }, [byNode, layout]);

  if (run.isError) return <ErrorState message={describeError(run.error)} onRetry={() => void run.refetch()} />;
  if (!r || !graph) return <Skeleton className="h-[70vh]" />;
  const order = [...layout.numbers.keys()];
  const active = r.steps.filter((s) => s.status === "ACTIVE").sort((a, b) => order.indexOf(a.node_id) - order.indexOf(b.node_id));
  const selected = r.steps.find((s) => s.id === picked) ?? active[0] ?? [...r.steps].sort((a, b) => order.indexOf(a.node_id) - order.indexOf(b.node_id))[0];
  const numberOf = (nodeId: string) => layout.numbers.get(nodeId) ?? "";
  const pickNode = (nodeId: string) => setPicked(byNode.get(nodeId)?.id ?? null);
  const stats: [string, string][] = [
    ["Planned", formatQty(r.planned_qty)], ["Accepted", formatQty(r.accepted_qty)], ["Rejected", formatQty(r.rejected_qty)], ["Rework", formatQty(r.rework_qty)],
    ["Yield", r.yield_pct ? `${formatQty(r.yield_pct, 1)}%` : "—"], ...(canMoney ? [["Unit cost", formatMoney(r.computed_unit_cost)] as [string, string]] : []),
  ];

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        crumbs={[{ label: "Operations", href: p() }, { label: "Period runs", href: p("/runs") }, { label: r.run_title }]}
        title={<span className="flex flex-wrap items-center gap-2">{r.run_title} <RunStatusBadge status={r.status} /></span>}
        description={`${r.stock_item_name ?? r.workflow_name} · ${periodLabel(r.period_month)} · ${r.started_at ? `started ${formatDate(r.started_at)}` : RUN_LABEL[r.status]} · workflow ${r.workflow_name}`}
        actions={<RunActions run={r} />}
      />
      <section aria-label="Run totals" className="grid grid-cols-3 gap-2 sm:grid-cols-6">
        {stats.map(([k, v]) => (
          <div key={k} className="rounded-xl bg-muted-surface px-3 py-2">
            <div className="text-[11.5px] text-fg-muted">{k}</div>
            <div className="tabular text-lg font-semibold text-ink">{v}</div>
          </div>
        ))}
      </section>
      {r.status === "QC_HOLD" && r.hold_reason ? <Hint tone="warning" title="On QC hold">{r.hold_reason}</Hint> : null}
      {r.status === "CANCELLED" && r.cancel_reason ? <Hint tone="danger" title="Cancelled">{r.cancel_reason}</Hint> : null}

      {/* Phones: buttons → step & workflow → KPIs. Desktop: details left; buttons then KPIs right. */}
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_clamp(300px,30vw,420px)] lg:grid-rows-[auto_1fr]">
        <RunSideActions run={r} className="lg:col-start-2 lg:row-start-1" />
        <div className="flex min-w-0 flex-col gap-4 lg:col-start-1 lg:row-span-2 lg:row-start-1">
          <div className="rounded-2xl border border-line bg-surface px-4 py-4">
            {selected ? <StepCard key={selected.id} run={r} step={selected} graph={graph} number={numberOf(selected.node_id)} numberOf={numberOf} /> : <p className="m-0 text-fg-muted">No steps.</p>}
          </div>
          <RunReports run={r} step={selected} number={selected ? numberOf(selected.node_id) : ""} />
          <OpsPanel icon={GitBranch} tone="violet" title="Steps" description="Click a step to open it · numbers run from start to finish, parallel steps get .1, .2"
            actions={<Segmented aria-label="Steps view" value={view} onChange={setView} options={[{ value: "flow", label: "Flow" }, { value: "chart", label: "Chart" }, { value: "table", label: "Table" }]} />}>
            <div className="-mx-4 -mb-4 overflow-hidden rounded-b-2xl border-t border-line">
              {view === "flow" ? (
                <StepFlow graph={graph} layout={layout} steps={r.steps} selectedNodeId={selected?.node_id ?? null} onPick={pickNode} />
              ) : view === "chart" ? (
                <div style={{ height: "min(62vh, 600px)" }} className="bg-canvas">
                  <FlowCanvas graph={graph} readOnly selectedId={selected?.node_id ?? null} decorate={decorate} taken={taken}
                    onSelect={(sel) => { if (sel?.kind === "node") pickNode(sel.id); }} />
                </div>
              ) : (
                <div className="p-4"><StepLogTable steps={r.steps} numbers={layout.numbers} onPick={(s) => setPicked(s.id)} /></div>
              )}
              {view !== "table" ? (
                <div className="flex flex-wrap gap-3 border-t border-line px-4 py-2 text-[11.5px] text-fg-muted" aria-label="Legend">
                  {[["bg-success", "Done"], ["bg-sky", "Running"], ["bg-teal", "Signed off"], ["bg-fg-faint", "Waiting"], ["bg-danger", "Rejected"], ["bg-violet", "Skipped"]].map(([c, l]) => (
                    <span key={l} className="flex items-center gap-1.5"><span className={`size-2 rounded-[2px] ${c}`} />{l}</span>
                  ))}
                  {view === "flow" ? <span className="flex items-center gap-1.5"><span className="h-0 w-4 border-t-2 border-dashed border-warning" />Rework</span> : null}
                  {view === "flow" ? <span className="flex items-center gap-1.5"><span className="h-0 w-4 border-t-2 border-dashed border-danger" />Reject</span> : null}
                </div>
              ) : null}
            </div>
          </OpsPanel>
        </div>
        <div className="min-w-0 lg:col-start-2 lg:row-start-2"><RunSidePanel run={r} /></div>
      </div>
    </div>
  );
}
