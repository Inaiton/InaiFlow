"use client";

import { CheckCheck, ClipboardCheck, Gauge, PencilLine, Ruler, StickyNote } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Button, DecimalInput, Dialog, DialogContent, Field, Hint, IconTile, NativeSelect, Textarea } from "@/components/ui";
import type { Schemas } from "@/core/api/types";
import { describeError } from "@/core/api/error-messages";
import { add, cmp, formatQty, sub } from "@/core/money";
import { useCan } from "@/core/permissions/Can";
import { uuid } from "@/lib/uuid";
import { useInstruments } from "../../api/iso";
import { useEditStep, useExecuteStep } from "../../api/runs";
import type { WorkflowNode } from "../../lib/graph";
import { acceptRemainder, checkCounts, type StepCounts } from "../../lib/quantities";
import { countOutOfTolerance, quickQcAutofill } from "../../lib/tolerance";
import { QcReadingsTable } from "./QcReadingsTable";

type Step = Schemas["StepOut"];
export type QcMode = "record" | "edit";

/** Units recorded at a step so far (what a correction must add up to). */
export const recordedQty = (s: Step) => add(add(s.accepted_qty ?? "0", s.rejected_qty ?? "0"), s.rework_qty ?? "0");
/** Units still waiting at a step. */
export const waitingQty = (s: Step) => sub(s.input_qty ?? "0", recordedQty(s));

function Section({ n, icon: Icon, title, hint, children }: { n: number; icon: typeof Ruler; title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-col gap-0.5">
        <h3 className="m-0 flex items-center gap-2 text-[15px] font-semibold text-fg">
          <span className="tabular text-fg-muted">{n}.</span>{title}<Icon className="size-4 text-fg" strokeWidth={2.2} aria-hidden />
        </h3>
        {hint ? <p className="m-0 text-[12.5px] text-fg-muted">{hint}</p> : null}
      </div>
      <div className="flex flex-col gap-4 rounded-2xl border-2 border-line p-4">{children}</div>
    </section>
  );
}

/**
 * The one QC entry popup: totals only (no per-unit entry). Blank readings take the nominal value and are tagged
 * “Auto · nominal”. In edit mode the counts must still add up to what was recorded; later steps re-flow on save.
 */
export function QcEntryDialog({ open, onOpenChange, runId, step, node, number, mode }: {
  open: boolean; onOpenChange: (o: boolean) => void; runId: string; step: Step; node: WorkflowNode | undefined; number: string; mode: QcMode;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open ? <QcEntryBody onClose={() => onOpenChange(false)} runId={runId} step={step} node={node} number={number} mode={mode} /> : null}
    </Dialog>
  );
}

function QcEntryBody({ onClose, runId, step, node, number, mode }: { onClose: () => void; runId: string; step: Step; node: WorkflowNode | undefined; number: string; mode: QcMode }) {
  const edit = mode === "edit";
  const fields = useMemo(() => node?.config.qc_fields ?? [], [node]);
  const canIso = useCan("operations.iso_compliance", "READ");
  const canOverride = useCan("operations.qc_signoff", "FULL");
  const instruments = useInstruments(undefined, canIso);
  const execute = useExecuteStep(runId);
  const correct = useEditStep(runId);
  const [key] = useState(() => uuid());
  const total = edit ? recordedQty(step) : waitingQty(step);
  const [counts, setCounts] = useState<StepCounts>(() => edit
    ? { input: total, accepted: step.accepted_qty ?? "0", rejected: step.rejected_qty ?? "0", rework: step.rework_qty ?? "0" }
    : cmp(total, "0") > 0 ? { input: total, accepted: total, rejected: "0", rework: "" } : { input: "", accepted: "", rejected: "0", rework: "" });
  const typed = useMemo(() => Object.fromEntries(Object.entries(step.qc_measurements ?? {}).filter(([, r]) => r.value && !r.auto_filled).map(([k, r]) => [k, r.value as string])), [step]);
  const [values, setValues] = useState<Record<string, string>>(typed);
  const filled = quickQcAutofill(fields, values);
  const auto = new Set(Object.entries(filled).filter(([, r]) => r.autoFilled).map(([k]) => k));
  const shown = Object.fromEntries(Object.entries(filled).map(([k, r]) => [k, r.value]));
  const [instrumentId, setInstrumentId] = useState(step.instrument_id ?? "");
  const [defect, setDefect] = useState("");
  const [notes, setNotes] = useState(step.notes ?? "");
  const [override, setOverride] = useState("");
  const [error, setError] = useState<string | null>(null);

  const check = checkCounts(counts);
  const out = countOutOfTolerance(fields, shown);
  const moreRejects = edit ? cmp(counts.rejected || "0", step.rejected_qty ?? "0") > 0 : check.needsDefect;
  const needInstrument = Boolean(node?.config.instrument_required) && canIso && !instrumentId;
  const lockedNote = step.is_locked || error?.includes("Signed-off");
  const ready = check.ok && !needInstrument && (!moreRejects || defect.trim().length > 0) && (!step.is_locked || override.trim().length >= 3);
  const setCount = (f: keyof StepCounts) => (v: string | null) => setCounts((c) => ({ ...c, [f]: v ?? "" }));
  const busy = execute.isPending || correct.isPending;

  const submit = async () => {
    setError(null);
    const measurements = Object.fromEntries(Object.entries(values).filter(([, v]) => v.trim() !== ""));
    const common = { accepted_qty: counts.accepted || "0", rejected_qty: counts.rejected || "0", rework_qty: counts.rework || "0", measurements,
      instrument_id: instrumentId || null, notes: notes.trim() || null, defect_description: moreRejects ? defect.trim() : null, override_reason: override.trim() || null };
    try {
      const res = edit
        ? await correct.mutateAsync({ stepId: step.id, body: common })
        : await execute.mutateAsync({ stepId: step.id, key, body: { ...common, input_qty: counts.input, quick_qc: true } });
      const bits = [`${formatQty(res.step.accepted_qty)} accepted`];
      if (res.ncr) bits.push(`${res.ncr.ncr_number} raised`);
      if (res.stock_voucher_id) bits.push("stock updated in Accounts");
      if (edit && res.activated_step_ids.length) bits.push(`${res.activated_step_ids.length} later step(s) updated`);
      toast.success(`${step.step_name} ${edit ? "corrected" : "recorded"}`, { description: bits.join(" · ") });
      onClose();
    } catch (e) {
      setError(describeError(e));
    }
  };

  const err = check.errors;
  return (
    <DialogContent
      size="lg"
      title={<span className="flex items-center gap-3 text-[19px] font-semibold tracking-[-0.2px]"><IconTile icon={edit ? PencilLine : ClipboardCheck} tone={edit ? "orange" : "sky"} size={42} />{edit ? "Edit QC entry" : "QC entry"}</span>}
      description={`Step ${number} · ${step.step_name} · ${formatQty(total)} units ${edit ? "recorded" : "waiting"}`}
      className="max-sm:top-0 max-sm:left-0 max-sm:h-dvh max-sm:max-h-none max-sm:w-full max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-none max-sm:border-0 sm:max-h-[88vh] sm:border-2"
      footer={
        <div className="flex w-full items-center gap-2">
          <span className="flex-1 text-[12.5px]" aria-live="polite">
            {err.sum ? <span className="font-medium text-warning-text">{err.sum}</span> : check.ok ? <span className="font-medium text-success-text">Units add up · {formatQty(check.total)} of {formatQty(total)}</span> : null}
          </span>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={!ready} loading={busy} onClick={() => void submit()}>{edit ? "Save correction" : "Save entry"}</Button>
        </div>
      }
    >
      <form className="flex flex-col gap-5" noValidate onSubmit={(e) => { e.preventDefault(); if (ready) void submit(); }}>
        {edit ? <Hint tone="warning" title="Later steps update automatically">Counts must still add up to {formatQty(total)}. Units no longer passed on are taken back from later steps, and stock in Accounts is adjusted.</Hint> : null}
        {!edit && cmp(counts.input || "0", total) > 0 ? (
          <Hint tone="sky" title={`${formatQty(sub(counts.input, total))} units will be pulled from earlier steps`}>Only {formatQty(total)} are waiting here. The rest come from the nearest earlier steps with units waiting and are marked as passed through the steps in between.</Hint>
        ) : null}
        <Section n={1} icon={CheckCheck} title="Counts" hint={edit ? "Totals only — how many passed, failed or go back for rework" : "Enter any number of units — the rest stay waiting for a later entry"}>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Field label={edit ? "Recorded" : "Units"} hint={edit ? "Fixed" : `${formatQty(total)} waiting here`}>
              <DecimalInput kind="qty" decimals={4} value={counts.input} disabled={edit} onValueChange={setCount("input")} />
            </Field>
            <Field label="Accepted" error={err.accepted}><DecimalInput kind="qty" decimals={4} value={counts.accepted} onValueChange={setCount("accepted")} /></Field>
            <Field label="Rejected" error={err.rejected}><DecimalInput kind="qty" decimals={4} value={counts.rejected} onValueChange={setCount("rejected")} /></Field>
            <Field label="Rework" error={err.rework}><DecimalInput kind="qty" decimals={4} value={counts.rework} onValueChange={setCount("rework")} /></Field>
          </div>
          {err.sum ? <Button size="sm" variant="ghost" className="self-start" onClick={() => setCounts(acceptRemainder(counts))}><CheckCheck /> Rest are accepted</Button> : null}
          {moreRejects ? (
            <Field label="What was wrong with the rejected units?" required hint="Goes on the NCR that is raised automatically">
              <Textarea value={defect} onChange={(e) => setDefect(e.target.value)} placeholder="Bore oversize on 15 parts" />
            </Field>
          ) : null}
        </Section>
        {fields.length ? (
          <Section n={2} icon={Ruler} title="Readings" hint="Optional. Leave blank to use the nominal value (tagged “Auto · nominal” on reports).">
            <QcReadingsTable fields={fields} values={shown} auto={auto} onChange={(k, v) => setValues((s) => ({ ...s, [k]: v }))} />
            {out > 0 ? <Hint tone="warning">{out} reading(s) out of tolerance — check the rejected count.</Hint> : null}
          </Section>
        ) : null}
        <Section n={fields.length ? 3 : 2} icon={fields.length || node?.config.instrument_required ? Gauge : StickyNote} title={canIso ? "Gauge & notes" : "Notes"}>
          {canIso && (node?.config.instrument_required || (instruments.data?.length ?? 0) > 0) ? (
            <Field label="Gauge / instrument" required={Boolean(node?.config.instrument_required)} hint="Expired instruments can’t be used">
              <NativeSelect value={instrumentId} onChange={(e) => setInstrumentId(e.target.value)}>
                <option value="">{node?.config.instrument_required ? "Choose an instrument" : "None"}</option>
                {(instruments.data ?? []).map((i) => (
                  <option key={i.id} value={i.id} disabled={i.status === "EXPIRED"}>{i.instrument_code} · {i.name}{i.status === "EXPIRED" ? " (expired)" : i.status === "DUE_SOON" ? ` (due in ${i.days_to_due} d)` : ""}</option>
                ))}
              </NativeSelect>
            </Field>
          ) : null}
          <Field label="Notes"><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Anything the next shift should know" /></Field>
          {lockedNote && canOverride ? (
            <Field label="Override reason" required={step.is_locked} hint="Signed-off steps change only with a reason. It is recorded in the audit log.">
              <Textarea value={override} onChange={(e) => setOverride(e.target.value)} />
            </Field>
          ) : null}
        </Section>
        {error ? <Hint tone="danger" title="Not saved">{error}</Hint> : null}
      </form>
    </DialogContent>
  );
}
