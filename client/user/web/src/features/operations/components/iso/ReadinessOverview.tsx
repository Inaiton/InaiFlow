"use client";

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { ErrorState, Skeleton } from "@/components/ui";
import { describeError } from "@/core/api/error-messages";
import { useInstruments, useReadiness } from "../../api/iso";
import { useOpsPath } from "../../paths";
import { groupTools, ToolsBar } from "../tools/ToolsExpiry";
import { Progress } from "../shared/Progress";

export function ReadinessOverview({ onGo }: { onGo: (tab: string) => void }) {
  const r = useReadiness();
  if (r.isError) return <ErrorState message={describeError(r.error)} onRetry={() => void r.refetch()} />;
  if (!r.data) return <Skeleton className="h-60" />;
  const d = r.data;
  return (
    <div className="flex flex-col gap-5 pt-2">
      <ToolsClause />
      <section aria-label="Readiness by clause" className="flex flex-col gap-2">
        <h3 className="m-0 text-[13.5px] font-semibold text-fg">By clause</h3>
        {d.by_clause.map((c) => (
          <button key={c.clause} type="button" onClick={() => onGo("checklist")} className="grid grid-cols-[56px_1fr_minmax(120px,220px)_70px] items-center gap-3 rounded-lg px-2 py-1.5 text-left text-[13px] hover:bg-subtle">
            <span className="font-semibold text-fg">{c.clause}</span>
            <span className="truncate text-fg-2">{c.title}</span>
            <Progress value={Number(c.score_pct)} tone="bg-indigo" label={`Clause ${c.clause}`} />
            <span className="tabular text-right text-xs text-fg-muted">{c.compliant}/{c.total}</span>
          </button>
        ))}
      </section>
    </div>
  );
}

/** Clause 7.1.5 (monitoring & measuring resources) is backed by the tool register. */
function ToolsClause() {
  const p = useOpsPath();
  const list = useInstruments();
  const total = list.data?.length ?? 0;
  return (
    <section aria-label="Measuring tools" className="flex flex-col gap-2 rounded-xl border border-line p-3">
      <div className="flex items-center gap-2">
        <h3 className="m-0 flex-1 text-[13.5px] font-semibold text-fg">7.1.5 · Measuring tools</h3>
        <Link href={p("/tools")} className="inline-flex items-center gap-0.5 text-xs text-link">Tools management <ChevronRight className="size-3" /></Link>
      </div>
      {!list.data ? <Skeleton className="h-8" /> : total ? <ToolsBar groups={groupTools(list.data)} total={total} /> : (
        <p className="m-0 text-xs text-fg-muted">No tools registered — auditors expect calibrated gauges for every QC reading.</p>
      )}
    </section>
  );
}
