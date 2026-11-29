"use client";

import { ChevronDown, ChevronLeft, ChevronRight, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { Button, IconTile, Popover, PopoverContent, PopoverTrigger, type Tone } from "@/components/ui";
import { monthKey, monthLabel, type MonthKey } from "@/core/dates";
import { cn } from "@/lib/utils";

/**
 * Operations page frame: content on the left, a KPI rail on the right.
 * lg+: fills the viewport (topbar + main padding ≈ 104px) and only inner panels scroll; on short
 * screens the min-height kicks in and the page scrolls instead. Below lg the KPIs move on top (2 per row on phones).
 */
export function OpsPage({ header, kpis, children }: { header: ReactNode; kpis: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-4 lg:h-[calc(100dvh-104px)] lg:min-h-[620px]">
      {header}
      <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[minmax(0,1fr)_clamp(236px,21vw,400px)]">
        <aside
          aria-label="Key figures"
          className="grid grid-cols-2 content-start gap-2.5 sm:grid-cols-3 md:grid-cols-4 lg:col-start-2 lg:row-start-1 lg:grid-cols-1 lg:overflow-y-auto lg:overscroll-contain lg:pr-0.5"
        >
          {kpis}
        </aside>
        <div className="flex min-h-0 min-w-0 flex-col gap-4 lg:col-start-1 lg:row-start-1">{children}</div>
      </div>
    </div>
  );
}

/** Bordered panel with icon + title on the left and actions on the right. Bleeds to the screen edge on phones. */
export function OpsPanel({
  icon, tone = "indigo", title, description, actions, children, className, "aria-label": ariaLabel,
}: {
  icon: LucideIcon; tone?: Tone; title: ReactNode; description?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; "aria-label"?: string;
}) {
  return (
    <section
      aria-label={ariaLabel}
      className={cn(
        "flex min-w-0 flex-col gap-3 border-line bg-surface px-3 py-3.5 max-sm:-mx-4 max-sm:border-y sm:rounded-2xl sm:border sm:px-5 sm:py-4",
        className,
      )}
    >
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <IconTile icon={icon} tone={tone} size={38} />
          <div className="flex min-w-0 flex-col">
            <h2 className="m-0 truncate text-[17px] font-semibold text-fg">{title}</h2>
            {description ? <span className="truncate text-[13px] text-fg-muted">{description}</span> : null}
          </div>
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </header>
      {children}
    </section>
  );
}

/** Compact KPI tile for the rail (horizontal, ~64px tall so 7–8 fit a 1080p rail). */
export function OpsKpi({
  label, value, icon, tone = "indigo", hint, href,
}: { label: string; value: ReactNode; icon: LucideIcon; tone?: Tone; hint?: ReactNode; href?: string }) {
  const body = (
    <>
      <IconTile icon={icon} tone={tone} size={36} className="max-sm:hidden" />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex items-center gap-1.5 truncate text-[12.5px] font-medium text-fg-muted">
          <IconTile icon={icon} tone={tone} size={20} className="sm:hidden" />
          {label}
        </span>
        <span className="tabular truncate text-xl font-semibold tracking-[-0.2px] text-ink">{value}</span>
        {hint ? <span className="truncate text-[11.5px] text-fg-muted">{hint}</span> : null}
      </span>
    </>
  );
  const cls = "flex min-w-0 items-center gap-3 rounded-xl bg-muted-surface px-3 py-2.5 no-underline";
  return href ? (
    <Link href={href} className={cn(cls, "hover:bg-subtle focus-visible:bg-subtle")} aria-label={`${label}: open`}>{body}</Link>
  ) : (
    <article className={cls}>{body}</article>
  );
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sept", "Oct", "Nov", "Dec"];

/** Custom month + year dropdown: year stepper over a 4×3 month grid. Value is `YYYY-MM`. */
export function MonthYearPicker({ value, onChange }: { value: MonthKey; onChange: (m: MonthKey) => void }) {
  const [open, setOpen] = useState(false);
  const [year, setYear] = useState(Number(value.slice(0, 4)));
  const current = monthKey(new Date());
  const pick = (i: number) => {
    onChange(`${year}-${String(i + 1).padStart(2, "0")}`);
    setOpen(false);
  };
  return (
    <Popover open={open} onOpenChange={(o) => { setOpen(o); if (o) setYear(Number(value.slice(0, 4))); }}>
      <PopoverTrigger asChild>
        <Button variant="secondary" className="min-w-32 justify-between" aria-label={`Period: ${monthLabel(value)}`}>
          {monthLabel(value)} <ChevronDown className="size-4 opacity-60" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-60 p-2.5">
        <div className="mb-2 flex items-center justify-between">
          <Button size="icon-sm" variant="ghost" aria-label="Previous year" onClick={() => setYear((y) => y - 1)}><ChevronLeft /></Button>
          <span className="tabular text-[13px] font-semibold text-fg">{year}</span>
          <Button size="icon-sm" variant="ghost" aria-label="Next year" onClick={() => setYear((y) => y + 1)}><ChevronRight /></Button>
        </div>
        <div className="grid grid-cols-3 gap-1" role="group" aria-label={`Months of ${year}`}>
          {MONTHS.map((m, i) => {
            const key = `${year}-${String(i + 1).padStart(2, "0")}`;
            const selected = key === value;
            return (
              <button
                key={m}
                type="button"
                aria-pressed={selected}
                onClick={() => pick(i)}
                className={cn(
                  "rounded-md px-2 py-1.5 text-[12.5px]",
                  selected ? "bg-primary font-semibold text-white" : "text-fg hover:bg-subtle",
                  !selected && key === current && "font-semibold text-primary-text",
                )}
              >
                {m}
              </button>
            );
          })}
        </div>
        {value !== current ? (
          <button type="button" onClick={() => { onChange(current); setOpen(false); }} className="mt-2 w-full rounded-md py-1 text-xs text-link hover:bg-subtle">
            Jump to this month
          </button>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}
