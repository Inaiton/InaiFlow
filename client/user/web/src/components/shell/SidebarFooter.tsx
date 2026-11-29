"use client";

import { formatDate, fyProgress } from "@/core/dates";
import { useOrg } from "@/core/org/OrgProvider";
import { cn } from "@/lib/utils";
import { AccountMenu } from "./AccountMenu";

/** FY meter (folds away when collapsed) and the account/org chip at the bottom of the tenant sidebar. */
export function SidebarFooter({ collapsed }: { collapsed: boolean }) {
  const { context } = useOrg();
  const fy = context.current_fy;
  const pct = fyProgress(fy);
  return (
    <div className="flex flex-col">
      <div
        className={cn("grid transition-[grid-template-rows,opacity,margin] duration-300 ease-out", collapsed ? "mb-0 grid-rows-[0fr] opacity-0" : "mb-3 grid-rows-[1fr] opacity-100")}
        inert={collapsed}
      >
        <div className="min-h-0 overflow-hidden">
          <div className="flex flex-col gap-2 rounded-2xl border border-line bg-surface px-3.5 py-3">
            <div className="flex items-center justify-between text-xs text-fg-muted">
              <span>Financial year</span>
              <span className="tabular">{pct}%</span>
            </div>
            <span className="text-[13px] font-semibold whitespace-nowrap text-fg">{fy.label}</span>
            <div className="h-1.5 rounded-[3px] bg-line" aria-hidden>
              <div className="h-1.5 rounded-[3px] bg-indigo" style={{ width: `${pct}%` }} />
            </div>
            <span className="text-[11.5px] whitespace-nowrap text-fg-muted">{formatDate(fy.start)} – {formatDate(fy.end)}</span>
          </div>
        </div>
      </div>
      <AccountMenu collapsed={collapsed} />
    </div>
  );
}
