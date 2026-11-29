"use client";

import { ArrowDownUp, Link2, Package, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { Badge, Button, Dialog, DialogContent, IconTile, Input, NativeSelect, Skeleton } from "@/components/ui";
import type { Schemas } from "@/core/api/types";
import { formatDate, monthKey, monthStart, type MonthKey } from "@/core/dates";
import { cmp, formatMoney } from "@/core/money";
import { cn } from "@/lib/utils";
import { useVoucherSearch, type VoucherSearch } from "../../api/lookups";
import { useLinkVoucher } from "../../api/runs";
import { MonthYearPicker } from "../shared/OpsLayout";

type Run = Schemas["RunOut"];
type V = Schemas["VoucherSummary"];
type Sort = "date-desc" | "date-asc" | "amount-desc" | "amount-asc" | "number";

const TYPES = [["", "All types"], ["PURCHASE", "Purchase"], ["SALES", "Sales"], ["JOURNAL", "Journal"], ["PAYMENT", "Payment"], ["RECEIPT", "Receipt"],
  ["DEBIT_NOTE", "Debit note"], ["CREDIT_NOTE", "Credit note"], ["STOCK_JOURNAL", "Stock journal"], ["MFG_JOURNAL", "Mfg journal"]] as const;

function monthEnd(m: MonthKey): string {
  const [y = 0, mo = 1] = m.split("-").map(Number);
  return new Date(Date.UTC(y, mo, 0)).toISOString().slice(0, 10);
}

function sortRows(rows: V[], sort: Sort): V[] {
  const r = [...rows];
  if (sort === "date-desc") r.sort((a, b) => b.voucher_date.localeCompare(a.voucher_date) || b.created_at.localeCompare(a.created_at));
  if (sort === "date-asc") r.sort((a, b) => a.voucher_date.localeCompare(b.voucher_date) || a.created_at.localeCompare(b.created_at));
  if (sort === "amount-desc") r.sort((a, b) => cmp(b.total_amount, a.total_amount));
  if (sort === "amount-asc") r.sort((a, b) => cmp(a.total_amount, b.total_amount));
  if (sort === "number") r.sort((a, b) => a.voucher_number.localeCompare(b.voucher_number, undefined, { numeric: true }));
  return r;
}

/** Link-voucher browser: search, type, month and sort; vouchers that carry this run's component come first. */
export function VoucherBrowserDialog({ open, onOpenChange, run }: { open: boolean; onOpenChange: (o: boolean) => void; run: Run }) {
  const link = useLinkVoucher(run.id);
  const [q, setQ] = useState("");
  const [type, setType] = useState("");
  const [month, setMonth] = useState<MonthKey | "all">(monthKey(new Date()));
  const [sort, setSort] = useState<Sort>("date-desc");
  const [picked, setPicked] = useState<string | null>(null);
  const [stepId, setStepId] = useState("");
  const base: VoucherSearch = { q, base_type: type || undefined, ...(month === "all" ? {} : { date_from: monthStart(month), date_to: monthEnd(month) }) };
  const related = useVoucherSearch({ ...base, stock_item_id: run.stock_item_id ?? undefined }, open && Boolean(run.stock_item_id));
  const all = useVoucherSearch(base, open);
  const relatedIds = useMemo(() => new Set((related.data?.items ?? []).map((v) => v.id)), [related.data]);
  const mine = sortRows(related.data?.items ?? [], sort);
  const others = sortRows((all.data?.items ?? []).filter((v) => !relatedIds.has(v.id)), sort);
  const chosen = [...mine, ...others].find((v) => v.id === picked);

  const submit = async () => {
    if (!picked) return;
    await link.mutateAsync({ voucher_id: picked, step_id: stepId || null });
    setPicked(null);
    onOpenChange(false);
  };
  const row = (v: V) => {
    const on = v.id === picked;
    const here = v.linked_period_run_id === run.id;
    return (
      <tr key={v.id} onClick={() => !here && setPicked(v.id)} aria-selected={on}
        className={cn("cursor-pointer border-b border-line last:border-b-0", on ? "bg-primary-tint" : "hover:bg-subtle", here && "cursor-default opacity-60")}>
        <td className="px-3 py-2 whitespace-nowrap">{formatDate(v.voucher_date)}</td>
        <td className="px-3 py-2 whitespace-nowrap">{v.voucher_type_name}</td>
        <td className="tabular px-3 py-2 whitespace-nowrap font-medium text-fg">{v.voucher_number}</td>
        <td className="max-w-48 truncate px-3 py-2">{v.party_name ?? "—"}</td>
        <td className="tabular px-3 py-2 text-right whitespace-nowrap font-medium text-fg">{formatMoney(v.total_amount)}</td>
        <td className="px-3 py-2 text-right whitespace-nowrap">
          {here ? <Badge tone="success">Linked here</Badge> : v.linked_period_run_id ? <Badge tone="warning">Other run</Badge> : null}
        </td>
      </tr>
    );
  };
  const table = (title: string, rows: V[], loading: boolean, icon?: boolean) => (
    <section className="flex flex-col gap-1.5">
      <h3 className="m-0 flex items-center gap-1.5 text-[12px] font-semibold tracking-[0.4px] text-fg-muted uppercase">{icon ? <Package className="size-3.5" aria-hidden /> : null}{title} · {rows.length}</h3>
      {loading ? <Skeleton className="h-16" /> : rows.length === 0 ? <p className="m-0 rounded-xl bg-canvas px-3 py-3 text-[12.5px] text-fg-muted">None for these filters.</p> : (
        <div className="overflow-x-auto rounded-xl border border-line">
          <table className="w-full min-w-[640px] border-collapse text-[12.5px]">
            <thead><tr className="bg-subtle text-left text-[11px] tracking-[0.4px] text-fg-muted uppercase">
              <th className="px-3 py-2 font-semibold">Date</th><th className="px-3 py-2 font-semibold">Type</th><th className="px-3 py-2 font-semibold">No.</th>
              <th className="px-3 py-2 font-semibold">Party</th><th className="px-3 py-2 text-right font-semibold">Amount</th><th className="px-3 py-2" />
            </tr></thead>
            <tbody>{rows.map(row)}</tbody>
          </table>
        </div>
      )}
    </section>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="xl"
        title={<span className="flex items-center gap-3 text-[19px] font-semibold tracking-[-0.2px]"><IconTile icon={Link2} tone="teal" size={42} />Link a voucher</span>}
        description={`${run.run_title}${run.stock_item_name ? ` · bills with ${run.stock_item_name} first` : ""}`}
        className="sm:h-[min(88vh,760px)] sm:max-h-none"
        footer={
          <div className="flex w-full flex-wrap items-center gap-2">
            <span className="min-w-0 flex-1 truncate text-[12.5px] text-fg-muted">{chosen ? `${chosen.voucher_type_name} ${chosen.voucher_number} · ${formatMoney(chosen.total_amount)}` : "Pick a voucher"}</span>
            <NativeSelect aria-label="Link to step" className="w-52" value={stepId} onChange={(e) => setStepId(e.target.value)}>
              <option value="">Whole run</option>
              {run.steps.map((s) => <option key={s.id} value={s.id}>{s.step_name}</option>)}
            </NativeSelect>
            <Button onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button variant="primary" disabled={!picked} loading={link.isPending} onClick={() => void submit()}><Link2 /> Link voucher</Button>
          </div>
        }>
        <div className="flex flex-col gap-4">
          <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_160px_auto_170px]">
            <Input prefix={<Search className="size-4" />} placeholder="Number, party or narration" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search vouchers" />
            <NativeSelect aria-label="Voucher type" value={type} onChange={(e) => setType(e.target.value)}>{TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</NativeSelect>
            <div className="flex items-center gap-1">
              {month === "all" ? <Button onClick={() => setMonth(monthKey(new Date()))}>All dates</Button> : <MonthYearPicker value={month} onChange={setMonth} />}
              {month !== "all" ? <Button variant="ghost" size="sm" onClick={() => setMonth("all")}>All dates</Button> : null}
            </div>
            <NativeSelect aria-label="Sort" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
              <option value="date-desc">Newest first</option><option value="date-asc">Oldest first</option>
              <option value="amount-desc">Amount ↓</option><option value="amount-asc">Amount ↑</option><option value="number">Voucher no.</option>
            </NativeSelect>
          </div>
          <p className="m-0 flex items-center gap-1.5 text-[12px] text-fg-muted"><ArrowDownUp className="size-3.5" aria-hidden /> Click a row to pick it. Vouchers already on this run are greyed out.</p>
          {run.stock_item_id ? table(`With ${run.stock_item_name ?? "this component"}`, mine, related.isPending, true) : null}
          {table(run.stock_item_id ? "Other vouchers" : "Vouchers", others, all.isPending)}
        </div>
      </DialogContent>
    </Dialog>
  );
}
