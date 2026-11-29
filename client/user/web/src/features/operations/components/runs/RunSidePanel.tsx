"use client";

import { ChevronDown, FilePlus2, Gauge, Info, Link2, Pause, Play, Plus, Unlink, Wallet, XCircle } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { Button, ConfirmDialog, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui";
import type { Schemas } from "@/core/api/types";
import { formatDate } from "@/core/dates";
import { add, cmp, formatMoney, formatQty } from "@/core/money";
import { useCan } from "@/core/permissions/Can";
import { useOrg } from "@/core/org/OrgProvider";
import { useRunAction, useRunReasonAction, useUnlinkVoucher } from "../../api/runs";
import { OpsPanel } from "../shared/OpsLayout";
import { Progress } from "../shared/Progress";
import { periodLabel } from "../shared/status";
import { PostingDialog } from "./MoneyDialogs";
import { waitingQty } from "./QcEntryDialog";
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

const pct = (part: string, whole: string) => (cmp(whole, "0") > 0 ? (Number(part) * 100) / Number(whole) : 0);

function Kpi({ label, value, sub, progress, tone }: { label: string; value: ReactNode; sub?: string; progress?: number; tone?: string }) {
  return (
    <div className="flex flex-col gap-1.5 rounded-xl bg-canvas px-3 py-2.5">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[12px] text-fg-muted">{label}</span>
        <span className="tabular text-[16px] font-semibold text-ink">{value}</span>
      </div>
      {progress !== undefined ? <Progress value={progress} label={label} tone={tone} /> : null}
      {sub ? <span className="text-[11.5px] text-fg-muted">{sub}</span> : null}
    </div>
  );
}

/** Voucher actions and run controls (hold / resume / cancel). First on phones, top of the right column on desktop. */
export function RunSideActions({ run, className }: { run: Run; className?: string }) {
  const { slug } = useOrg();
  const canMoney = useCan("operations.runs_accounting", "READ");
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
  if (!(canMoney || (open && canRun))) return null;
  return (
    <div className={className}>
      {canMoney || (open && canRun) ? (
        <div className="grid grid-cols-2 gap-2">
          {canPost ? <Button size="lg" onClick={() => setDlg("link")}><Link2 /> Link voucher</Button> : null}
          {canPost && canVoucher ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild><Button size="lg" variant="primary"><FilePlus2 /> Create voucher <ChevronDown /></Button></DropdownMenuTrigger>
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
          {open && canRun && run.status === "IN_PROGRESS" ? <Button onClick={() => setDlg("hold")}><Pause /> QC hold</Button> : null}
          {open && canRun && run.status === "QC_HOLD" ? <Button loading={resume.isPending} onClick={() => resume.mutate()}><Play /> Resume</Button> : null}
          {open && canFull ? <Button variant="destructive" onClick={() => setDlg("cancel")}><XCircle /> Cancel run</Button> : null}
        </div>
      ) : null}
      <VoucherBrowserDialog open={dlg === "link"} onOpenChange={(o) => setDlg(o ? "link" : null)} run={run} />
      <ConfirmDialog open={dlg === "hold"} onOpenChange={(o) => !o && setDlg(null)} title="Put the run on QC hold?" description="Nobody can record steps until it is resumed." requireReason confirmLabel="Hold run"
        loading={hold.isPending} onConfirm={async (r) => { await hold.mutateAsync(r); setDlg(null); }} />
      <ConfirmDialog open={dlg === "cancel"} onOpenChange={(o) => !o && setDlg(null)} title="Cancel this run?" description="The run stops for good. Posted vouchers stay in Accounts." requireReason destructive confirmLabel="Cancel run"
        loading={cancel.isPending} onConfirm={async (r) => { await cancel.mutateAsync(r); setDlg(null); }} />
    </div>
  );
}

/** KPIs, money flow and key details. Bottom of the page on phones, right column on desktop. */
export function RunSidePanel({ run }: { run: Run }) {
  const canMoney = useCan("operations.runs_accounting", "READ");
  const canPost = useCan("operations.runs_accounting", "WRITE") && run.status !== "COMPLETED" && run.status !== "CANCELLED";
  const unlink = useUnlinkVoucher(run.id);
  const [dlg, setDlg] = useState<"post" | null>(null);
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
  const [y = 0, mo = 1] = run.period_month.split("-").map(Number);
  const dim = new Date(y, mo, 0).getDate();
  const now = new Date(nowMs);
  const monthUsed = now.getFullYear() * 12 + now.getMonth() > y * 12 + mo - 1 ? 100 : now.getFullYear() === y && now.getMonth() === mo - 1 ? (now.getDate() * 100) / dim : 0;

  return (
    <div className="flex flex-col gap-4">
      <OpsPanel icon={Gauge} tone="teal" title="Run health" description={active.length ? `Now at ${active.map((s) => s.step_name).join(" ‖ ")}` : undefined}>
        <div className="flex flex-col gap-2">
          <Kpi label="Steps done" value={`${done} / ${steps.length}`} progress={Number(run.progress_pct)} tone="bg-sky" />
          <Kpi label="Output vs plan" value={`${formatQty(run.accepted_qty)} / ${formatQty(run.planned_qty)}`} progress={pct(run.accepted_qty, run.planned_qty)} sub={`Yield ${run.yield_pct ? `${formatQty(run.yield_pct, 1)}%` : "—"}`} />
          <Kpi label="Work in progress" value={formatQty(wip)} progress={pct(wip, run.planned_qty)} tone="bg-sky" sub="Units waiting at running steps" />
          <Kpi label="Rejected" value={formatQty(run.rejected_qty)} progress={pct(run.rejected_qty, run.planned_qty)} tone="bg-danger" sub="Share of planned units scrapped" />
          <Kpi label="Rework" value={formatQty(run.rework_qty)} progress={pct(run.rework_qty, run.planned_qty)} tone="bg-warning" />
          <Kpi label="QC signed off" value={`${signed} / ${executed.length}`} progress={executed.length ? (signed * 100) / executed.length : 0} tone="bg-teal" sub="Recorded steps locked by QC" />
          <Kpi label="Period used" value={periodLabel(run.period_month)} progress={monthUsed} tone="bg-violet" sub={days !== null ? `Running ${days} day${days === 1 ? "" : "s"}` : "Not started"} />
        </div>
      </OpsPanel>

      {canMoney ? (
        <OpsPanel icon={Wallet} tone="orange" title="Money flow" description={`${vouchers} voucher${vouchers === 1 ? "" : "s"} linked`}
          actions={canPost ? <Button size="sm" onClick={() => setDlg("post")}><Plus /> Post Dr / Cr</Button> : undefined}>
          <div className="grid grid-cols-2 gap-2">
            <Kpi label="Net cost" value={formatMoney(m.net_cost)} />
            <Kpi label="Unit cost" value={formatMoney(m.unit_cost)} sub={`over ${formatQty(m.accepted_qty)} accepted`} />
            <Kpi label="Debits" value={formatMoney(m.total_debit)} />
            <Kpi label="Credits" value={formatMoney(m.total_credit)} />
          </div>
          <ul className="m-0 flex max-h-64 list-none flex-col gap-1 overflow-y-auto p-0">
            {[...m.debits.map((l) => ({ ...l, side: "Dr" })), ...m.credits.map((l) => ({ ...l, side: "Cr" }))].map((l, i) => (
              <li key={`${l.voucher_id ?? "x"}-${i}`} className="flex items-center gap-2 rounded-lg bg-canvas px-2.5 py-1.5 text-[12.5px]">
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
        </OpsPanel>
      ) : null}

      <OpsPanel icon={Info} tone="indigo" title="Key details">
        <dl className="m-0 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-[12.5px]">
          {([
            ["Component", run.stock_item_name ?? "—"],
            ["Workflow", run.workflow_name],
            ["Period", periodLabel(run.period_month)],
            ["Planned", formatQty(run.planned_qty)],
            ["Started", run.started_at ? formatDate(run.started_at) : "Not yet"],
            ["Completed", run.completed_at ? formatDate(run.completed_at) : "—"],
            ["Created by", run.created_by_name],
            ["Created", formatDate(run.created_at)],
            ["Cost centre", run.cost_centre_id ? "Linked" : "—"],
            ["Document folder", run.doc_folder_id ? "Locked folder" : "—"],
          ] as const).map(([k, v]) => (
            <div key={k} className="contents"><dt className="text-fg-muted">{k}</dt><dd className="m-0 truncate text-right font-medium text-fg">{v}</dd></div>
          ))}
        </dl>
      </OpsPanel>

      <PostingDialog open={dlg === "post"} onOpenChange={(o) => setDlg(o ? "post" : null)} run={run} />
      <ConfirmDialog open={Boolean(unlinkId)} onOpenChange={(o) => !o && setUnlinkId(null)} title="Unlink this voucher?" description="The voucher stays in Accounts; it just stops counting toward this run." confirmLabel="Unlink"
        loading={unlink.isPending} onConfirm={async () => { if (unlinkId) await unlink.mutateAsync(unlinkId); setUnlinkId(null); }} />
    </div>
  );
}
