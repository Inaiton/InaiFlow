"use client";

import { ChevronRight, Gauge, Settings2 } from "lucide-react";
import Link from "next/link";
import { Button, ErrorState, Skeleton } from "@/components/ui";
import type { Schemas } from "@/core/api/types";
import { describeError } from "@/core/api/error-messages";
import { formatDate } from "@/core/dates";
import { cn } from "@/lib/utils";
import { useInstruments } from "../../api/iso";
import { useOpsPath } from "../../paths";
import { OpsPanel } from "../shared/OpsLayout";

type Instrument = Schemas["InstrumentOut"];

export const TOOL_BANDS = [
  { status: "VALID", label: "Good", bar: "bg-success", dot: "bg-success", text: "text-success-text" },
  { status: "DUE_SOON", label: "Expiring soon", bar: "bg-warning", dot: "bg-warning", text: "text-warning-text" },
  { status: "EXPIRED", label: "Expired", bar: "bg-danger", dot: "bg-danger", text: "text-danger-text" },
] as const;

export function groupTools(list: Instrument[] | undefined) {
  return Object.fromEntries(TOOL_BANDS.map((b) => [b.status, (list ?? []).filter((i) => i.status === b.status)])) as Record<string, Instrument[]>;
}

/** One stacked horizontal bar (green / yellow / red) with a legend. */
export function ToolsBar({ groups, total }: { groups: Record<string, Instrument[]>; total: number }) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex h-3 w-full overflow-hidden rounded-full bg-line" role="img"
        aria-label={TOOL_BANDS.map((b) => `${groups[b.status]?.length ?? 0} ${b.label.toLowerCase()}`).join(", ")}>
        {TOOL_BANDS.map((b) => {
          const n = groups[b.status]?.length ?? 0;
          return n ? <div key={b.status} className={cn("h-full transition-[width] duration-500 [&:not(:last-child)]:border-r-2 [&:not(:last-child)]:border-surface", b.bar)} style={{ width: `${(n / total) * 100}%` }} /> : null;
        })}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-fg-muted">
        {TOOL_BANDS.map((b) => (
          <span key={b.status} className="inline-flex items-center gap-1.5">
            <span className={cn("size-2 rounded-full", b.dot)} aria-hidden />
            {b.label} <span className="tabular font-semibold text-fg">{groups[b.status]?.length ?? 0}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

/** Overview footer panel: expiry bar + collapsible per-status lists. */
export function ToolsExpiryPanel() {
  const p = useOpsPath();
  const list = useInstruments();
  const groups = groupTools(list.data);
  const total = list.data?.length ?? 0;
  return (
    <OpsPanel
      icon={Gauge}
      tone="orange"
      title="Tools expiry"
      description={total ? `${total} tools · calibration status` : "Calibration status of gauges and instruments"}
      className="flex-none"
      actions={<Button asChild variant="secondary"><Link href={p("/tools")}><Settings2 /> Manage tools</Link></Button>}
    >
      {list.isError ? <ErrorState message={describeError(list.error)} onRetry={() => void list.refetch()} /> : !list.data ? <Skeleton className="h-12" /> : total === 0 ? (
        <p className="m-0 text-[13px] text-fg-muted">No tools yet. <Link href={p("/tools")} className="text-link">Add your gauges</Link> to track calibration.</p>
      ) : (
        <>
          <ToolsBar groups={groups} total={total} />
          <div className="grid gap-2 sm:grid-cols-3">
            {[...TOOL_BANDS].reverse().map((b) => {
              const items = groups[b.status] ?? [];
              return (
                <details key={b.status} className="group rounded-lg border border-line [&[open]]:bg-canvas" open={false}>
                  <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2 text-[13px] [&::-webkit-details-marker]:hidden">
                    <span className={cn("size-2 rounded-full", b.dot)} aria-hidden />
                    <span className="flex-1 font-medium text-fg">{b.label}</span>
                    <span className={cn("tabular font-semibold", b.text)}>{items.length}</span>
                    <ChevronRight className="size-3.5 text-fg-faint transition-transform group-open:rotate-90" aria-hidden />
                  </summary>
                  <ul className="m-0 flex max-h-36 list-none flex-col overflow-y-auto border-t border-line p-0">
                    {items.length === 0 ? <li className="px-3 py-2 text-xs text-fg-muted">None</li> : items.map((i) => (
                      <li key={i.id} className="flex items-center gap-2 px-3 py-1.5 text-xs">
                        <span className="font-semibold text-fg">{i.instrument_code}</span>
                        <span className="min-w-0 flex-1 truncate text-fg-muted">{i.name}</span>
                        <span className="tabular text-fg-muted">{i.status === "EXPIRED" ? `expired ${formatDate(i.next_due_date, "dd MMM")}` : `${i.days_to_due} d`}</span>
                      </li>
                    ))}
                  </ul>
                </details>
              );
            })}
          </div>
        </>
      )}
    </OpsPanel>
  );
}
