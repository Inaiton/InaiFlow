"use client";

import { Boxes, CircleDashed, CirclePlay, Cog, IndianRupee, Package, Percent, GitBranchPlus, PackagePlus, Search, Workflow, CircleAlert } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { Button, DataTable, EmptyState, ErrorState, Input, PageHeader, Segmented, Tooltip, type ColumnDef } from "@/components/ui";
import type { Schemas } from "@/core/api/types";
import { describeError } from "@/core/api/error-messages";
import { formatDate } from "@/core/dates";
import { formatMoney, formatQty, sum } from "@/core/money";
import { Can } from "@/core/permissions/Can";
import { useOpsItems } from "../../api/items";
import { useOpsPath } from "../../paths";
import { OpsKpi, OpsPage, OpsPanel } from "../shared/OpsLayout";
import type { ItemKind } from "@/features/accounts/public";
import { ItemWizard } from "./ItemWizard";

type Item = Schemas["OpsItemOut"];
type Kind = "STOCK_ITEM" | "STANDALONE_PROCESS";
// shortcut: lists cap at the API max of 200 rows per type; add server paging when a tenant outgrows it.
const LIMIT = 200;

/** Pinned "current cycle" cell: icon only, tooltip for the detail. */
function CycleCell({ item }: { item: Item }) {
  const n = item.stats.active_run_count;
  const label = n ? `In current cycle · ${n} active run${n === 1 ? "" : "s"}` : item.workflow_count ? "Not in current cycle" : "No workflow yet";
  const Icon = n ? CirclePlay : item.workflow_count ? CircleDashed : CircleAlert;
  return (
    <Tooltip content={label}>
      <span role="img" aria-label={label} className="inline-flex">
        <Icon className={`size-[18px] ${n ? "text-sky-text" : item.workflow_count ? "text-fg-faint" : "text-warning-text"}`} aria-hidden />
      </span>
    </Tooltip>
  );
}

const avg = (vals: (string | null | undefined)[]) => {
  const xs = vals.filter((v): v is string => v != null).map(Number);
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
};

/** /operations/items — items and processes; a row opens its workflow info, or starts a workflow when it has none. */
export function ItemsPage() {
  const p = useOpsPath();
  const router = useRouter();
  const params = useSearchParams();
  const asked = params.get("new");
  const [q, setQ] = useState("");
  const [kind, setKind] = useState<Kind>(asked === "process" ? "STANDALONE_PROCESS" : "STOCK_ITEM");
  // `?new=item|process` (create menu, old /items/new links) opens the popup straight away.
  const [creating, setCreating] = useState<ItemKind | null>(asked === "item" || asked === "process" ? asked : null);
  const isProcess = kind === "STANDALONE_PROCESS";
  const table = useOpsItems({ q: q || undefined, target_type: kind, limit: LIMIT, offset: 0 });
  const all = useOpsItems({ target_type: kind, limit: LIMIT, offset: 0 });
  const other = useOpsItems({ target_type: isProcess ? "STOCK_ITEM" : "STANDALONE_PROCESS", limit: 1, offset: 0 });

  const k = useMemo(() => {
    const xs = all.data?.items ?? [];
    const withWf = xs.filter((i) => i.workflow_count > 0).length;
    return {
      total: all.data?.total, withWf, without: xs.length - withWf,
      inCycle: xs.filter((i) => i.stats.active_run_count > 0).length,
      runs: xs.reduce((a, i) => a + i.stats.run_count, 0),
      yield: avg(xs.map((i) => i.stats.avg_yield_pct)),
      value: sum(xs.map((i) => i.closing_value)),
      coverage: xs.length ? Math.round((withWf / xs.length) * 100) : 0,
    };
  }, [all.data]);

  const columns = useMemo<ColumnDef<Item, unknown>[]>(() => {
    const cols: (ColumnDef<Item, unknown> | false)[] = [
      { id: "sno", header: "S.No", cell: ({ row }) => <span className="tabular text-fg-muted">{row.index + 1}</span>, meta: { align: "right" } },
      {
        header: isProcess ? "Process" : "Item", accessorKey: "name",
        cell: ({ row }) => (
          <span className="flex min-w-0 flex-col">
            <span className="truncate font-semibold text-fg">{row.original.name}</span>
            <span className="truncate text-xs text-fg-muted">{row.original.sku_code ?? "No code"}</span>
          </span>
        ),
      },
      !isProcess && { header: "Group", cell: ({ row }) => row.original.stock_group_name ?? "—" },
      { header: "UOM", cell: ({ row }) => row.original.uom_primary },
      { header: "Unit price", accessorFn: (r) => Number(r.unit_price), cell: ({ row }) => formatMoney(row.original.unit_price), meta: { align: "right" } },
      !isProcess && { header: "HSN", cell: ({ row }) => row.original.hsn_sac_code ?? "—" },
      !isProcess && { header: "Closing qty", accessorFn: (r) => Number(r.closing_qty ?? 0), cell: ({ row }) => formatQty(row.original.closing_qty), meta: { align: "right" } },
      !isProcess && { header: "Stock value", accessorFn: (r) => Number(r.closing_value ?? 0), cell: ({ row }) => formatMoney(row.original.closing_value), meta: { align: "right" } },
      { header: "Workflows", accessorKey: "workflow_count", meta: { align: "right" } },
      { header: "Runs", accessorFn: (r) => r.stats.run_count, cell: ({ row }) => row.original.stats.run_count, meta: { align: "right" } },
      { header: "Avg yield", cell: ({ row }) => (row.original.stats.avg_yield_pct ? `${formatQty(row.original.stats.avg_yield_pct, 1)}%` : "—"), meta: { align: "right" } },
      { header: "Avg unit cost", cell: ({ row }) => (row.original.stats.avg_unit_cost ? formatMoney(row.original.stats.avg_unit_cost) : "—"), meta: { align: "right" } },
      { header: "Last run", cell: ({ row }) => (row.original.stats.last_run_at ? formatDate(row.original.stats.last_run_at) : "—") },
      { id: "cycle", header: "Cycle", cell: ({ row }) => <CycleCell item={row.original} />, meta: { sticky: "right", align: "center" } },
    ];
    return cols.filter(Boolean) as ColumnDef<Item, unknown>[];
  }, [isProcess]);

  const newBtn = (
    <Can permission="operations.items" level="WRITE">
      <Button variant="primary" onClick={() => setCreating(isProcess ? "process" : "item")}>{isProcess ? <><GitBranchPlus /> New process</> : <><PackagePlus /> New item</>}</Button>
    </Can>
  );
  const closeWizard = () => {
    setCreating(null);
    if (asked) router.replace(p("/items"), { scroll: false });
  };
  const noun = isProcess ? "processes" : "items";
  const n = <T,>(v: T) => (all.isPending ? "…" : v);

  return (
    <OpsPage
      header={<PageHeader crumbs={[{ label: "Operations", href: p() }, { label: "Items & processes" }]} title="Items & processes" description="What you make, and the workflow each one follows" />}
      kpis={
        <>
          <OpsKpi label={isProcess ? "Processes" : "Items"} value={n(k.total ?? 0)} icon={isProcess ? Cog : Package} tone="indigo"
            hint={other.data ? `${other.data.total} ${isProcess ? "stock items" : "processes"} too` : undefined} />
          <OpsKpi label="With a workflow" value={n(k.withWf)} icon={Workflow} tone="violet" hint={`${k.coverage}% covered`} />
          <OpsKpi label="Needs a workflow" value={n(k.without)} icon={CircleAlert} tone={k.without ? "warning" : "success"} hint="Click a row to create one" />
          <OpsKpi label="In current cycle" value={n(k.inCycle)} icon={CirclePlay} tone="sky" hint="Has an active run" />
          <OpsKpi label="Runs to date" value={n(k.runs)} icon={Boxes} tone="teal" hint={`Across all ${noun}`} />
          <OpsKpi label="Average yield" value={n(k.yield === null ? "—" : `${k.yield.toFixed(1)}%`)} icon={Percent} tone="success" hint="Mean of per-item yield" />
          {!isProcess ? <OpsKpi label="Stock value" value={n(formatMoney(k.value))} icon={IndianRupee} tone="orange" hint="Closing value (Accounts)" /> : null}
        </>
      }
    >
      <OpsPanel
        icon={isProcess ? Cog : Package}
        title={isProcess ? "Processes" : "Items"}
        description={table.data ? `${table.data.total} ${noun}${q ? " match" : ""}` : undefined}
        className="max-lg:min-h-[480px] lg:min-h-0 lg:flex-1"
        actions={
          <>
            <Input className="w-full sm:w-60" prefix={<Search className="size-4" />} placeholder={`Search ${noun}`} value={q} onChange={(e) => setQ(e.target.value)} aria-label={`Search ${noun}`} />
            <Segmented className="h-10" aria-label="Show" value={kind} onChange={setKind} options={[{ value: "STOCK_ITEM", label: "Items" }, { value: "STANDALONE_PROCESS", label: "Processes" }]} />
            {newBtn}
          </>
        }
      >
        {table.isError ? <ErrorState message={describeError(table.error)} onRetry={() => void table.refetch()} /> : (
          <DataTable
            scroll
            aria-label={isProcess ? "Processes" : "Items"}
            columns={columns}
            data={table.data?.items}
            loading={table.isPending}
            minWidth={isProcess ? 760 : 1040}
            pageSize={LIMIT}
            getRowId={(r) => r.id}
            onRowClick={(r) => router.push(r.workflow_count > 0 ? p(`/items/${r.id}`) : p(`/workflows/new?item=${r.id}`))}
            empty={<EmptyState icon={isProcess ? Cog : Package} tone="indigo" title={q ? `No ${noun} match` : `Add your first ${isProcess ? "process" : "item"}`}
              description={isProcess ? "A process is work you do without a stock item, like heat treatment for a customer." : "An item is the part a workflow produces."} action={q ? undefined : newBtn} />}
          />
        )}
      </OpsPanel>
      {creating ? <ItemWizard key={creating} kind={creating} open onOpenChange={(o) => !o && closeWizard()} /> : null}
    </OpsPage>
  );
}
