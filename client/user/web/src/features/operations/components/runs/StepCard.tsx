"use client";

import { ClipboardCheck, Lock, LockOpen, PencilLine } from "lucide-react";
import { useState } from "react";
import { Button, Hint } from "@/components/ui";
import type { Schemas } from "@/core/api/types";
import { formatDateTime } from "@/core/dates";
import { add, cmp, formatQty } from "@/core/money";
import { useCan } from "@/core/permissions/Can";
import { cn } from "@/lib/utils";
import { useSignoffStep } from "../../api/runs";
import { SHAPE_LABEL, type WorkflowGraph } from "../../lib/graph";
import { QcEntryDialog, recordedQty, waitingQty, type QcMode } from "./QcEntryDialog";
import { StepDialogs, type StepDialog } from "./StepDialogs";

type Run = Schemas["RunOut"];
type Step = Schemas["StepOut"];

const TYPE: Record<string, string> = { OVAL: "Start", RECTANGLE: "Process", DIAMOND: "QC", PARALLEL: "Parallel", TERMINATOR: "End" };
const DONE = new Set(["PASSED", "LOCKED", "SKIPPED", "REJECTED"]);

function Num({ label, value, big, tone }: { label: string; value: string; big?: boolean; tone?: string }) {
  return (
    <div className="flex flex-col">
      <span className="text-[12px] text-fg-muted">{label}</span>
      <span className={cn("tabular font-semibold", big ? "text-[26px] leading-tight text-ink" : "text-[16px] text-fg-2", tone)}>{value}</span>
    </div>
  );
}

/** Entry card: STEP <no> (green done · blue running · grey untouched), type + name, counts left, entry & sign-off right. */
export function StepCard({ run, step, graph, number }: { run: Run; step: Step; graph: WorkflowGraph; number: string }) {
  const canRun = useCan("operations.runs_execution", "WRITE");
  const canSign = useCan("operations.qc_signoff", "WRITE");
  const canOverride = useCan("operations.qc_signoff", "FULL");
  const signoff = useSignoffStep(run.id);
  const [dialog, setDialog] = useState<StepDialog>(null);
  const [qc, setQc] = useState<QcMode | null>(null);
  const node = graph.nodes.find((n) => n.id === step.node_id);
  const live = run.status === "IN_PROGRESS";
  const waiting = step.status === "PENDING" ? "0" : waitingQty(step);
  // Units waiting anywhere in the run can be pulled forward to this step by an entry.
  const runWaiting = add(...run.steps.filter((s) => s.status === "ACTIVE").map(waitingQty));
  const canRecord = live && canRun && !step.is_locked && cmp(runWaiting, "0") > 0;
  const canEdit = live && canRun && cmp(recordedQty(step), "0") > 0 && step.status !== "SKIPPED";
  const tone = DONE.has(step.status) ? "text-success-text" : step.status === "ACTIVE" ? "text-sky-text" : "text-fg-faint";
  const rejects = cmp(step.rejected_qty ?? "0", "0") > 0;

  return (
    <section aria-label={`Step ${number}`} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <span className={cn("tabular text-[13px] font-bold tracking-[0.6px] uppercase", tone)}>Step : {number}</span>
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex-none rounded-md border border-line px-2 py-0.5 text-[11.5px] font-semibold text-fg-2" title={SHAPE_LABEL[step.node_shape]}>{TYPE[step.node_shape]}</span>
          <h2 className="m-0 truncate text-[20px] font-semibold text-fg">{step.step_name}</h2>
        </div>
      </div>

      {step.is_locked ? <Hint tone="teal"><Lock className="mr-1 inline size-3.5" />Signed off by {step.signed_off_by_name} · {formatDateTime(step.signed_off_at)}</Hint> : null}
      {!live && run.status !== "COMPLETED" && run.status !== "CANCELLED" ? <Hint tone="warning">The run is {run.status === "QC_HOLD" ? "on QC hold" : "not started"} — resume it to record entries.</Hint> : null}

      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_200px]">
        <div className="grid grid-cols-2 gap-x-6 gap-y-3">
          <Num big label="Arrived" value={formatQty(step.input_qty ?? "0")} />
          <Num big label="Accepted" value={formatQty(step.accepted_qty ?? "0")} tone="text-success-text" />
          <Num label="Rejected" value={formatQty(step.rejected_qty ?? "0")} tone={rejects ? "text-danger-text" : undefined} />
          <Num label="Waiting" value={formatQty(waiting)} tone={cmp(waiting, "0") > 0 ? "text-sky-text" : undefined} />
        </div>
        <div className="flex flex-col gap-2 rounded-xl border border-line p-2.5">
          {canRecord ? <Button variant="primary" onClick={() => setQc("record")}><ClipboardCheck /> Entry</Button> : null}
          {canEdit ? <Button onClick={() => setQc("edit")}><PencilLine /> Edit entry</Button> : null}
          {canSign && live && !step.is_locked && step.executed_at ? <Button loading={signoff.isPending} onClick={() => signoff.mutate(step.id)}><Lock /> Sign off</Button> : null}
          {canOverride && step.is_locked && run.status !== "COMPLETED" ? <Button variant="destructive" onClick={() => setDialog({ kind: "reopen" })}><LockOpen /> Reopen</Button> : null}
          {!canRecord && !canEdit && !(canSign && live && step.executed_at) ? <p className="m-0 py-1 text-center text-[12px] text-fg-muted">{step.status === "PENDING" ? "No units have reached this step" : "Nothing to do here"}</p> : null}
        </div>
      </div>

      <p className="m-0 border-t border-line pt-3 text-[12.5px] text-fg-muted">
        Recorded by <span className="font-medium text-fg">{step.executed_at ? `${step.executed_by_name ?? "—"} · ${formatDateTime(step.executed_at)}` : "—"}</span>
      </p>

      <QcEntryDialog open={qc !== null} onOpenChange={(o) => !o && setQc(null)} runId={run.id} step={step} node={node} number={number} mode={qc ?? "record"} />
      <StepDialogs runId={run.id} step={step} node={node} dialog={dialog} onClose={() => setDialog(null)} />
    </section>
  );
}
