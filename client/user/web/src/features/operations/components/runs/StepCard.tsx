"use client";

import { ClipboardCheck, FastForward, Lock, LockOpen, PencilLine, ThumbsUp } from "lucide-react";
import { useState } from "react";
import { Badge, Button, Hint } from "@/components/ui";
import type { Schemas } from "@/core/api/types";
import { formatDateTime } from "@/core/dates";
import { cmp, formatQty } from "@/core/money";
import { useCan } from "@/core/permissions/Can";
import { cn } from "@/lib/utils";
import { useSignoffStep } from "../../api/runs";
import { SHAPE_LABEL, type WorkflowGraph } from "../../lib/graph";
import { toleranceHint } from "../../lib/tolerance";
import { StepStatusBadge } from "../shared/status";
import { QcEntryDialog, recordedQty, waitingQty, type QcMode } from "./QcEntryDialog";
import { StepDialogs, type StepDialog } from "./StepDialogs";

type Run = Schemas["RunOut"];
type Step = Schemas["StepOut"];

function Stat({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div className="flex flex-col rounded-xl bg-canvas px-3 py-2">
      <span className="text-[11.5px] text-fg-muted">{label}</span>
      <span className={cn("tabular text-[17px] font-semibold text-ink", tone)}>{value}</span>
    </div>
  );
}

/** Top-left card: everything about the picked step, with the one QC entry button and the other step actions. */
export function StepCard({ run, step, graph, number, numberOf }: { run: Run; step: Step; graph: WorkflowGraph; number: string; numberOf: (nodeId: string) => string }) {
  const canRun = useCan("operations.runs_execution", "WRITE");
  const canSign = useCan("operations.qc_signoff", "WRITE");
  const canOverride = useCan("operations.qc_signoff", "FULL");
  const signoff = useSignoffStep(run.id);
  const [dialog, setDialog] = useState<StepDialog>(null);
  const [qc, setQc] = useState<QcMode | null>(null);
  const node = graph.nodes.find((n) => n.id === step.node_id);
  const live = run.status === "IN_PROGRESS";
  const waiting = waitingQty(step);
  const recorded = recordedQty(step);
  const hasWaiting = step.status !== "PENDING" && cmp(waiting, "0") > 0;
  const canRecord = live && canRun && hasWaiting;
  const canEdit = live && canRun && cmp(recorded, "0") > 0 && step.status !== "SKIPPED";
  const outs = graph.edges.filter((e) => e.source === step.node_id);
  const qtyFor = (b: string) => (b === "REJECT" ? step.rejected_qty : b === "REWORK" ? step.rework_qty : step.accepted_qty);
  const fields = node?.config.qc_fields ?? [];
  const rejects = cmp(step.rejected_qty ?? "0", "0") > 0;

  return (
    <section aria-label={`Step ${number}`} className="flex flex-col gap-4">
      <div className="flex items-start gap-3">
        <span className="tabular grid h-12 min-w-12 flex-none place-items-center rounded-xl bg-primary px-2 text-[17px] font-bold text-white">{number}</span>
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="text-[11px] font-semibold tracking-wide text-fg-muted uppercase">{SHAPE_LABEL[step.node_shape]}{node?.config.machine ? ` · ${node.config.machine}` : ""}{node?.config.assigned_role_code ? ` · ${node.config.assigned_role_code.replace(/_/g, " ").toLowerCase()}` : ""}</span>
          <h2 className="m-0 truncate text-[19px] font-semibold text-fg">{step.step_name}</h2>
          {node?.config.std_cycle_time_mins ? <span className="text-[12px] text-fg-muted">Standard cycle {formatQty(node.config.std_cycle_time_mins)} min/unit</span> : null}
        </div>
        <div className="flex flex-col items-end gap-1">
          <StepStatusBadge status={step.status} />
          {step.quick_qc ? <Badge tone="gray">Auto readings</Badge> : null}
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2 2xl:grid-cols-5">
        <Stat label="Arrived" value={formatQty(step.input_qty ?? "0")} />
        <Stat label="Waiting" value={formatQty(hasWaiting ? waiting : "0")} tone={hasWaiting ? "text-sky-text" : undefined} />
        <Stat label="Accepted" value={formatQty(step.accepted_qty ?? "0")} tone="text-success-text" />
        <Stat label="Rejected" value={formatQty(step.rejected_qty ?? "0")} tone={rejects ? "text-danger-text" : undefined} />
        <Stat label="Rework" value={formatQty(step.rework_qty ?? "0")} />
      </div>

      {step.is_locked ? <Hint tone="teal" title="Signed off & locked"><Lock className="mr-1 inline size-3.5" />{step.signed_off_by_name} · {formatDateTime(step.signed_off_at)}</Hint> : null}
      {step.status === "PENDING" ? <p className="m-0 text-[13px] text-fg-muted">Waiting for earlier steps.</p> : null}
      {!live && run.status !== "COMPLETED" && run.status !== "CANCELLED" && hasWaiting ? <Hint tone="warning">The run is {run.status === "QC_HOLD" ? "on QC hold" : "not started"} — resume it to record this step.</Hint> : null}

      <div className="flex flex-wrap gap-2">
        {canRecord ? <Button variant="primary" size="lg" onClick={() => setQc("record")}><ClipboardCheck /> QC entry</Button> : null}
        {canEdit ? <Button size="lg" onClick={() => setQc("edit")}><PencilLine /> Edit entry</Button> : null}
        {canRecord ? <Button size="lg" onClick={() => setDialog({ kind: "succeed" })}><ThumbsUp /> Mark success</Button> : null}
        {canRecord && node?.config.skippable && step.node_shape !== "TERMINATOR" ? <Button size="lg" onClick={() => setDialog({ kind: "skip" })}><FastForward /> Skip</Button> : null}
        {canSign && live && !step.is_locked && step.executed_at ? <Button size="lg" loading={signoff.isPending} onClick={() => signoff.mutate(step.id)}><Lock /> Sign off</Button> : null}
        {canOverride && step.is_locked && run.status !== "COMPLETED" ? <Button size="lg" variant="destructive" onClick={() => setDialog({ kind: "reopen" })}><LockOpen /> Reopen</Button> : null}
      </div>

      {step.executed_at || outs.length || fields.length ? (
        <div className={cn("grid gap-3", fields.length > 0 && "md:grid-cols-2")}>
          <dl className="m-0 flex flex-col gap-1.5 text-[12.5px]">
            {step.executed_at ? <div className="flex justify-between gap-2"><dt className="text-fg-muted">Recorded by</dt><dd className="m-0 truncate font-medium text-fg">{step.executed_by_name ?? "—"} · {formatDateTime(step.executed_at)}</dd></div> : null}
            {step.skip_reason ? <div className="flex justify-between gap-2"><dt className="text-fg-muted">Skipped because</dt><dd className="m-0 font-medium text-fg">{step.skip_reason}</dd></div> : null}
            {step.override_reason ? <div className="flex justify-between gap-2"><dt className="text-fg-muted">Override</dt><dd className="m-0 font-medium text-fg">{step.override_reason}</dd></div> : null}
            {step.notes ? <div className="flex justify-between gap-2"><dt className="text-fg-muted">Notes</dt><dd className="m-0 font-medium text-fg">{step.notes}</dd></div> : null}
            {outs.map((e) => (
              <div key={e.id} className="flex items-center justify-between gap-2 rounded-lg bg-canvas px-2.5 py-1.5">
                <dt className="truncate">{e.branch === "REJECT" ? "Reject" : e.branch === "REWORK" ? "Rework" : "Pass"} → {numberOf(e.target)} {graph.nodes.find((n) => n.id === e.target)?.label}</dt>
                <dd className={cn("tabular m-0", cmp(qtyFor(e.branch) ?? "0", "0") > 0 ? "font-semibold text-fg" : "text-fg-faint")}>{formatQty(qtyFor(e.branch) ?? "0")}</dd>
              </div>
            ))}
          </dl>
          {fields.length ? (
            <ul className="m-0 flex list-none flex-col gap-1.5 p-0 text-[12.5px]" aria-label="Readings">
              {fields.map((f) => {
                const r = step.qc_measurements[f.key];
                return (
                  <li key={f.key} className="flex items-center justify-between gap-2 rounded-lg bg-canvas px-2.5 py-1.5">
                    <span className="truncate text-fg-muted">{f.label}</span>
                    <span className={cn("tabular font-medium", r?.in_tolerance === false ? "text-danger-text" : "text-fg")}>
                      {r?.value ? `${r.value}${f.unit ? ` ${f.unit}` : ""}${r.auto_filled ? " · auto" : ""}` : toleranceHint(f)}
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : null}
        </div>
      ) : null}

      <QcEntryDialog open={qc !== null} onOpenChange={(o) => !o && setQc(null)} runId={run.id} step={step} node={node} number={number} mode={qc ?? "record"} />
      <StepDialogs runId={run.id} step={step} node={node} dialog={dialog} onClose={() => setDialog(null)} />
    </section>
  );
}
