"use client";

import { ChevronDown, FilePlus2, Gauge, Info, Link2, Pause, Play, Unlink, Wallet, XCircle } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button, ConfirmDialog, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui";
import type { Schemas } from "@/core/api/types";
import { formatDate } from "@/core/dates";
import { add, cmp, formatMoney, formatQty } from "@/core/money";
import { useCan } from "@/core/permissions/Can";
import { useOrg } from "@/core/org/OrgProvider";
import { useRunAction, useRunReasonAction, useUnlinkVoucher } from "../../api/runs";
import { OpsPanel } from "../shared/OpsLayout";
import { periodLabel } from "../shared/status";
import { waitingQty } from "./QcEntryDialog";
import { RunActions } from "./RunActions";
import { VoucherBrowserDialog } from "./VoucherBrowserDialog";

type Run = Schemas["RunOut"];

/** Voucher types a run usually needs; the voucher page opens with the component filled in. */
const CREATE_TYPES: [string, string, string][] = [
  ["PURCHASE", "Purchase", "Raw material or bought-out parts"],
  ["JOURNAL", "Journal", "Job work, labour or other direct cost"],
  ["PAYMENT", "Payment", "Cash or bank paid for this run"],
  ["STOCK_JOURNAL", "Stock journal", "Move stock between godowns"],
  ["MFG_JOURNAL", "Mfg journal", "Consume components, produce goods"],
  ["SALES", "Sales", "Sell finished goods"],
  ["DEBIT_NOTE", "Debit note", "Return material to a supplier"],
];

const pct = (part: string, whole: string) => (cmp(whole, "0") > 0 ? `${Math.round((Number(part) * 100) / Number(whole))}%` : "—");

/** Label / value pairs in two columns, separated only by thin lines. */
function Facts({ rows }: { rows: [string, string][] }) {
  return (
    <dl className="m-0 grid grid-cols-2 border-t border-l border-line text-[12.5px]">
      {rows.map(([k, v]) => (
        <div key={k} className="flex min-w-0 flex-col gap-0.5 border-r border-b border-line px-3 py-2">
          <dt className="truncate text-fg-muted">{k}</dt>
          <dd className="tabular m-0 truncate text-[14px] font-semibold text-fg">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Run buttons in one box: download · close, hold · cancel, link · create voucher. First on phones. */
export function RunSideActions({ run, className }: { run: Run; className?: string }) {
  const { slug } = useOrg();
  const canPost = useCan("operations.runs_accounting", "WRITE") && run.status !== "COMPLETED" && run.status !== "CANCELLED";
  const canVoucher = useCan("accounts.vouchers", "WRITE");
  const canRun = useCan("operations.runs_execution", "WRITE");
  const canFull = useCan("operations.runs_execution", "FULL");
  const resume = useRunAction(run.id, "resume");
  const hold = useRunReasonAction(run.id, "hold");
  const cancel = useRunReasonAction(run.id, "cancel");
  const [dlg, setDlg] = useState<"link" | "hold" | "cancel" | null>(null);
  const open = run.status !== "COMPLETED" && run.status !== "CANCELLED";
  const voucherHref = (base: string) => `/o/${slug}/accounts/vouchers/new?type=${base}${run.stock_item_id ? `&item=${run.stock_item_id}&qty=${encodeURIComponent(run.planned_qty)}` : ""}`;
  return (
    <div className={className}>
      <div className="grid grid-cols-2 gap-2 rounded-2xl border border-line bg-surface p-3">
        <RunActions run={run} />
        {open && canRun && run.status === "IN_PROGRESS" ? <Button onClick={() => setDlg("hold")}><Pause /> QC hold</Button> : null}
        {open && canRun && run.status === "QC_HOLD" ? <Button loading={resume.isPending} onClick={() => resume.mutate()}><Play /> Resume</Button> : null}
        {open && canFull ? <Button variant="destructive" onClick={() => setDlg("cancel")}><XCircle /> Cancel run</Button> : null}
        {canPost ? <Button onClick={() => setDlg("link")}><Link2 /> Link voucher</Button> : null}
        {canPost && canVoucher ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild><Button variant="primary"><FilePlus2 /> Create voucher <ChevronDown /></Button></DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-72">
              {CREATE_TYPES.map(([base, label, hint]) => (
                <DropdownMenuItem key={base} asChild>
                  <Link href={voucherHref(base)} className="flex flex-col items-start gap-0 no-underline">
                    <span className="text-[13px] font-medium text-fg">{label}</span>
                    <span className="text-[11.5px] text-fg-muted">{hint}</span>
                  </Link>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </div>
      <VoucherBrowserDialog open={dlg === "link"} onOpenChange={(o) => setDlg(o ? "link" : null)} run={run} />
      <ConfirmDialog open={dlg === "hold"} onOpenChange={(o) => !o && setDlg(null)} title="Put the run on QC hold?" description="Nobody can record steps until it is resumed." requireReason confirmLabel="Hold run"
        loading={hold.isPending} onConfirm={async (r) => { await hold.mutateAsync(r); setDlg(null); }} />
      <ConfirmDialog open={dlg === "cancel"} onOpenChange={(o) => !o && setDlg(null)} title="Cancel this run?" description="The run stops for good. Posted vouchers stay in Accounts." requireReason destructive confirmLabel="Cancel run"
        loading={cancel.isPending} onConfirm={async (r) => { await cancel.mutateAsync(r); setDlg(null); }} />
    </div>
  );
}

/** Key details, run details (text only) and money flow. Bottom of the page on phones, right column on desktop. */
export function RunSidePanel({ run }: { run: Run }) {
  const canMoney = useCan("operations.runs_accounting", "READ");
  const canPost = useCan("operations.runs_accounting", "WRITE") && run.status !== "COMPLETED" && run.status !== "CANCELLED";
  const unlink = useUnlinkVoucher(run.id);
  const [unlinkId, setUnlinkId] = useState<string | null>(null);
  const [nowMs] = useState(() => Date.now());
  const m = run.money_flow;
  const steps = run.steps;
  const done = steps.filter((s) => ["PASSED", "SKIPPED", "LOCKED", "REJECTED"].includes(s.status)).length;
  const executed = steps.filter((s) => s.executed_at);
  const signed = executed.filter((s) => s.is_locked).length;
  const wip = add(...steps.filter((s) => s.status === "ACTIVE").map(waitingQty));
  const active = steps.filter((s) => s.status === "ACTIVE");
  const days = run.started_at ? Math.max(0, Math.floor((nowMs - new Date(run.started_at).getTime()) / 86_400_000)) : null;
  const vouchers = new Set([...m.debits, ...m.credits].map((l) => l.voucher_id).filter(Boolean)).size;

  return (
    <div className="flex flex-col gap-4">
      <OpsPanel icon={Info} tone="indigo" title="Key details">
        <Facts rows={[
          ["Component", run.stock_item_name ?? "—"],
          ["Workflow", run.workflow_name],
          ["Period", periodLabel(run.period_month)],
          ["Planned", formatQty(run.planned_qty)],
          ["Started", run.started_at ? formatDate(run.started_at) : "Not yet"],
          ["Completed", run.completed_at ? formatDate(run.completed_at) : "—"],
          ["Created by", run.created_by_name],
          ["Created", formatDate(run.created_at)],
        ]} />
      </OpsPanel>

      <OpsPanel icon={Gauge} tone="teal" title="Run details" description={active.length ? `Now at ${active.map((s) => s.step_name).join(" ‖ ")}` : undefined}>
        <Facts rows={[
          ["Accepted", `${formatQty(run.accepted_qty)} / ${formatQty(run.planned_qty)}`],
          ["Yield", run.yield_pct ? `${formatQty(run.yield_pct, 1)}%` : "—"],
          ["Rejected", `${formatQty(run.rejected_qty)} · ${pct(run.rejected_qty, run.planned_qty)}`],
          ["Rework", `${formatQty(run.rework_qty)} · ${pct(run.rework_qty, run.planned_qty)}`],
          ["Work in progress", formatQty(wip)],
          ["Steps done", `${done} / ${steps.length} · ${formatQty(run.progress_pct, 0)}%`],
          ["QC signed off", `${signed} / ${executed.length}`],
          ["Running", days !== null ? `${days} day${days === 1 ? "" : "s"}` : "Not started"],
          ...(canMoney ? [["Unit cost", formatMoney(run.computed_unit_cost)] as [string, string]] : []),
        ]} />
      </OpsPanel>

      {canMoney ? (
        <OpsPanel icon={Wallet} tone="orange" title="Money flow" description={`${vouchers} voucher${vouchers === 1 ? "" : "s"} linked`}>
          <Facts rows={[["Net cost", formatMoney(m.net_cost)], ["Unit cost", formatMoney(m.unit_cost)], ["Debits", formatMoney(m.total_debit)], ["Credits", formatMoney(m.total_credit)]]} />
          {m.debits.length + m.credits.length ? (
            <ul className="m-0 flex max-h-64 list-none flex-col gap-1 overflow-y-auto p-0">
              {[...m.debits.map((l) => ({ ...l, side: "Dr" })), ...m.credits.map((l) => ({ ...l, side: "Cr" }))].map((l, i) => (
                <li key={`${l.voucher_id ?? "x"}-${i}`} className="flex items-center gap-2 border-b border-line py-1.5 text-[12.5px] last:border-b-0">
                  <span className="w-6 text-[11px] font-semibold text-fg-muted">{l.side}</span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-fg">{l.particulars}</span>
                    <span className="truncate text-[11px] text-fg-muted">{l.voucher_number ?? "—"} · {formatDate(l.date)}</span>
                  </span>
                  <span className="tabular font-medium text-fg">{formatMoney(l.amount)}</span>
                  {canPost && l.voucher_id ? <Button size="icon-sm" variant="ghost" aria-label="Unlink voucher" onClick={() => setUnlinkId(l.voucher_id)}><Unlink /></Button> : null}
                </li>
              ))}
            </ul>
          ) : null}
        </OpsPanel>
      ) : null}

      <ConfirmDialog open={Boolean(unlinkId)} onOpenChange={(o) => !o && setUnlinkId(null)} title="Unlink this voucher?" description="The voucher stays in Accounts; it just stops counting toward this run." confirmLabel="Unlink"
        loading={unlink.isPending} onConfirm={async () => { if (unlinkId) await unlink.mutateAsync(unlinkId); setUnlinkId(null); }} />
    </div>
  );
}
