"use client";

import { BadgePlus, Check, ChevronDown, CalendarClock, CircleCheck, Filter as FilterIcon, FileWarning, Gauge, Search, ShieldAlert, TimerReset, Wrench } from "lucide-react";
import { useMemo, useState } from "react";
import { Button, DataTable, EmptyState, ErrorState, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, Input, PageHeader, TONE_CLASSES, Tooltip, type ColumnDef } from "@/components/ui";
import type { Schemas } from "@/core/api/types";
import { describeError } from "@/core/api/error-messages";
import { formatDate } from "@/core/dates";
import { useCan } from "@/core/permissions/Can";
import { useInstruments } from "../../api/iso";
import { useOpsPath } from "../../paths";
import { OpsKpi, OpsPage, OpsPanel } from "../shared/OpsLayout";
import { InstrumentBadge } from "../shared/status";
import { CalibrateDialog, InstrumentDialog } from "./ToolDialogs";
import { groupTools, ToolsBar } from "./ToolsExpiry";

type Instrument = Schemas["InstrumentOut"];
type Filter = "" | "VALID" | "DUE_SOON" | "EXPIRED";

const STATUS_ICON: Record<string, [typeof Gauge, keyof typeof TONE_CLASSES, string]> = {
  VALID: [CircleCheck, "success", "Good"], DUE_SOON: [TimerReset, "warning", "Expiring soon"], EXPIRED: [ShieldAlert, "danger", "Expired"],
};

function ToolStatusCell({ status }: { status: string }) {
  const [Icon, tone, label] = STATUS_ICON[status] ?? [Gauge, "gray", status];
  return (
    <>
      <span className="sm:hidden">
        <Tooltip content={label}><span role="img" aria-label={label} className="inline-flex"><Icon className={`size-[18px] ${TONE_CLASSES[tone].text}`} aria-hidden /></span></Tooltip>
      </span>
      <span className="max-sm:hidden"><InstrumentBadge status={status} /></span>
    </>
  );
}

/** /operations/tools — gauge & instrument register with calibration. Expired tools block QC entry. */
export function ToolsPage() {
  const p = useOpsPath();
  const list = useInstruments();
  const canWrite = useCan("operations.iso_compliance", "WRITE");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<Filter>("");
  const [edit, setEdit] = useState<Instrument | "new" | null>(null);
  const [cal, setCal] = useState<Instrument | null>(null);

  const all = list.data;
  const groups = groupTools(all);
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (all ?? [])
      .filter((i) => !status || i.status === status)
      .filter((i) => !needle || [i.instrument_code, i.name, i.location ?? ""].some((s) => s.toLowerCase().includes(needle)))
      .sort((a, b) => a.days_to_due - b.days_to_due);
  }, [all, q, status]);

  const k = useMemo(() => {
    const xs = all ?? [];
    const upcoming = xs.filter((i) => i.status !== "EXPIRED").sort((a, b) => a.days_to_due - b.days_to_due)[0];
    return {
      week: xs.filter((i) => i.days_to_due >= 0 && i.days_to_due <= 7).length,
      noCert: xs.filter((i) => !i.certificate_doc_id).length,
      upcoming,
    };
  }, [all]);

  const cols = useMemo<ColumnDef<Instrument, unknown>[]>(() => [
    { id: "sno", header: "S.No", cell: ({ row }) => <span className="tabular text-fg-muted">{row.index + 1}</span>, meta: { align: "right" } },
    {
      header: "Tool", accessorKey: "instrument_code",
      cell: ({ row }) => (
        <span className="flex min-w-0 flex-col">
          <span className="font-semibold text-fg">{row.original.instrument_code}</span>
          <span className="truncate text-xs text-fg-muted">{row.original.name}</span>
        </span>
      ),
    },
    { header: "Location", cell: ({ row }) => row.original.location ?? "—" },
    { header: "Range", cell: ({ row }) => row.original.range_spec ?? "—" },
    { header: "Least count", cell: ({ row }) => row.original.least_count ?? "—" },
    { header: "Last calibrated", cell: ({ row }) => formatDate(row.original.last_calibrated_date) },
    { header: "Next due", cell: ({ row }) => formatDate(row.original.next_due_date) },
    {
      header: "Days left", accessorKey: "days_to_due", meta: { align: "right" },
      cell: ({ row }) => {
        const d = row.original.days_to_due;
        return <span className={d < 0 ? "font-semibold text-danger-text" : d <= 30 ? "font-semibold text-warning-text" : ""}>{d < 0 ? `${-d} overdue` : d}</span>;
      },
    },
    { header: "Certificate", cell: ({ row }) => (row.original.certificate_doc_id ? <span className="text-success-text">Attached</span> : <span className="text-fg-muted">Missing</span>) },
    {
      id: "act", header: "",
      cell: ({ row }) => canWrite ? (
        <span className="flex justify-end" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
          <Button size="sm" variant={row.original.status === "VALID" ? "ghost" : "primary"} onClick={() => setCal(row.original)}>Calibrate</Button>
        </span>
      ) : null,
    },
    { id: "status", header: "Status", accessorKey: "status", cell: ({ row }) => <ToolStatusCell status={row.original.status} />, meta: { sticky: "right", align: "center" } },
  ], [canWrite]);

  const addBtn = canWrite ? <Button variant="primary" onClick={() => setEdit("new")}><BadgePlus /> Add tool</Button> : null;
  const total = all?.length ?? 0;
  const n = <T,>(v: T) => (list.isPending ? "…" : v);

  return (
    <OpsPage
      header={<PageHeader crumbs={[{ label: "Operations", href: p() }, { label: "Tools management" }]} title="Tools management" description="Gauges, instruments and their calibration — expired tools block QC entry" />}
      kpis={
        <>
          <OpsKpi label="Total tools" value={n(total)} icon={Wrench} tone="indigo" hint="In the register" />
          <OpsKpi label="Good" value={n(groups.VALID?.length ?? 0)} icon={CircleCheck} tone="success" hint="Calibration valid" />
          <OpsKpi label="Expiring soon" value={n(groups.DUE_SOON?.length ?? 0)} icon={TimerReset} tone="warning" hint="Book calibration now" />
          <OpsKpi label="Expired" value={n(groups.EXPIRED?.length ?? 0)} icon={ShieldAlert} tone={groups.EXPIRED?.length ? "danger" : "success"} hint="Blocked from QC use" />
          <OpsKpi label="Due in 7 days" value={n(k.week)} icon={CalendarClock} tone="orange" hint="Inside one week" />
          <OpsKpi label="Next due" value={n(k.upcoming ? formatDate(k.upcoming.next_due_date, "dd MMM") : "—")} icon={Gauge} tone="sky" hint={k.upcoming ? k.upcoming.instrument_code : "Nothing scheduled"} />
          <OpsKpi label="Missing certificate" value={n(k.noCert)} icon={FileWarning} tone={k.noCert ? "warning" : "success"} hint="Auditors will ask for these" />
        </>
      }
    >
      <OpsPanel
        icon={Wrench}
        tone="orange"
        title="Tool register"
        description={all ? `${rows.length} of ${total} tools` : undefined}
        className="max-lg:min-h-[480px] lg:min-h-0 lg:flex-1"
        actions={
          <>
            <Input className="w-full sm:w-60" prefix={<Search className="size-4" />} placeholder="Search tools" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search tools" />
            <StatusFilter value={status} onChange={setStatus} />
            {addBtn}
          </>
        }
      >
        {total > 0 ? (
          <ToolsBar groups={groups} total={total} />
        ) : null}
        {list.isError ? <ErrorState message={describeError(list.error)} onRetry={() => void list.refetch()} /> : (
          <DataTable
            scroll
            aria-label="Tools"
            columns={cols}
            data={rows}
            loading={list.isPending}
            minWidth={1000}
            pageSize={500}
            getRowId={(i) => i.id}
            onRowClick={canWrite ? (i) => setEdit(i) : undefined}
            empty={<EmptyState icon={Wrench} tone="orange" title={q || status ? "No tools match" : "No tools yet"} description="Add gauges, micrometers and test equipment with their calibration due dates." />}
          />
        )}
      </OpsPanel>
      {edit ? <InstrumentDialog key={edit === "new" ? "new" : edit.id} instrument={edit === "new" ? undefined : edit} onClose={() => setEdit(null)} /> : null}
      {cal ? <CalibrateDialog key={cal.id} instrument={cal} onClose={() => setCal(null)} /> : null}
    </OpsPage>
  );
}

const FILTERS: { value: Filter; label: string; dot: string }[] = [
  { value: "", label: "All tools", dot: "bg-fg-faint" },
  { value: "VALID", label: "Good", dot: "bg-success" },
  { value: "DUE_SOON", label: "Expiring soon", dot: "bg-warning" },
  { value: "EXPIRED", label: "Expired", dot: "bg-danger" },
];

function StatusFilter({ value, onChange }: { value: Filter; onChange: (v: Filter) => void }) {
  const cur = FILTERS.find((f) => f.value === value) ?? FILTERS[0]!;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="secondary" className="min-w-40 justify-between" aria-label={`Status filter: ${cur.label}`}>
          <span className="inline-flex items-center gap-2"><FilterIcon className="text-fg-muted" />{cur.label}</span>
          <ChevronDown className="opacity-60" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {FILTERS.map((f) => (
          <DropdownMenuItem key={f.value || "all"} onSelect={() => onChange(f.value)}>
            <span className={`size-2 rounded-full ${f.dot}`} aria-hidden />
            <span className="flex-1">{f.label}</span>
            {f.value === value ? <Check /> : null}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
