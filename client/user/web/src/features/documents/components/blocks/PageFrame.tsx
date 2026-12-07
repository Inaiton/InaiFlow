"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { formatDate } from "@/core/dates";
import { useOrg } from "@/core/org/OrgProvider";
import { cn } from "@/lib/utils";
import { A4_H, A4_W } from "./A4Viewport";

/**
 * A4 report sheet with the fixed frame every report carries (matches the PDF export): a border, the company strip
 * top-left and the date top-right. Everything inside is the template's own content.
 */
export interface Signer { name?: string | null; date?: string | null }
export const SIGN_ROLES = ["Prepared by", "Reviewed by", "Approved by"] as const;

/** Footer signers from a document's ISO 7.5 approval trail. */
export const docSigners = (d: { prepared_by_name: string; created_at: string; reviewed_by_name: string | null; approved_by_name: string | null; approved_at: string | null }): Signer[] => [
  { name: d.prepared_by_name, date: d.created_at },
  { name: d.reviewed_by_name },
  { name: d.approved_by_name, date: d.approved_at },
];

export function PageFrame({ date, children, className, bodyClassName, signers = [], page, fixed = false }: {
  date?: string | null; children: ReactNode; className?: string; bodyClassName?: string;
  /** Prepared / reviewed / approved, in that order (names + dates once known; blank lines otherwise). */
  signers?: Signer[];
  /** "Page no of total" under the signatures. */
  page?: { no: number; of: number };
  /** Exactly one A4 sheet tall (paged documents); otherwise at least one. */
  fixed?: boolean;
}) {
  const { context } = useOrg();
  return (
    // fixed A4 width (zoom/scale it from outside, never reflow)
    <article className={cn("bg-white p-[18px] text-[13px] text-fg shadow-sm ring-1 ring-line", className)}
      style={{ width: A4_W, ...(fixed ? { height: A4_H } : { minHeight: A4_H }) }}>
      <div className="flex h-full min-h-[inherit] flex-col border-[1.5px] border-fg-2" style={fixed ? { height: "100%" } : undefined}>
        <header className="flex items-start gap-3 border-b border-fg-3/50 px-4 py-2.5">
          {context.logo_url ? <img src={context.logo_url} alt="" className="h-11 w-auto max-w-24 object-contain" /> : null}
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-[13.5px] font-bold">{context.legal_name}</span>
            {(context.letterhead ?? []).map((line) => <span key={line} className="text-[10.5px] leading-snug text-fg-muted">{line}</span>)}
          </span>
          <span className="flex-none text-[11.5px] text-fg-2">Date: {formatDate(date ?? new Date().toISOString())}</span>
        </header>
        <div data-page-body className={cn("flex min-h-0 flex-1 flex-col gap-3 px-5 py-4", bodyClassName)}>{children}</div>
        <footer aria-label="Authorised signatures" className="border-t border-fg-3/50">
          <table className="w-full table-fixed border-collapse text-[11px]">
            <colgroup><col style={{ width: "16%" }} /><col /><col /><col /></colgroup>
            <thead><tr><th className="border-r border-b border-fg-3/40 px-2 py-1" />{SIGN_ROLES.map((r) => <th key={r} className="border-r border-b border-fg-3/40 px-2 py-1 text-left font-semibold last:border-r-0">{r}</th>)}</tr></thead>
            <tbody>
              {(["Name", "Signature", "Date"] as const).map((label) => (
                <tr key={label}>
                  <th className="border-r border-b border-fg-3/40 px-2 py-1 text-left font-medium text-fg-muted">{label}</th>
                  {SIGN_ROLES.map((r, i) => (
                    <td key={r} className={cn("border-r border-b border-fg-3/40 px-2 last:border-r-0", label === "Signature" ? "h-10" : "py-1")}>
                      {label === "Name" ? signers[i]?.name ?? "" : label === "Date" && signers[i]?.date ? formatDate(signers[i]!.date) : ""}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <div className="flex justify-end px-2 py-0.5 text-[10px] text-fg-muted">Page {page?.no ?? 1} of {page?.of ?? 1}</div>
        </footer>
      </div>
    </article>
  );
}

export interface PageItem { key: string; node: ReactNode; breakAfter?: boolean }

/**
 * Flows blocks over as many A4 sheets as they need; every sheet repeats the frame (company strip, signature footer,
 * page number). A hidden copy measures each block, so pages re-flow as content, fonts or images change.
 * A block taller than a whole page stays on one sheet and overflows it.
 */
export function PagedDocument({ items, date, signers, bodyClassName }: { items: PageItem[]; date?: string | null; signers?: Signer[]; bodyClassName?: string }) {
  const measure = useRef<HTMLDivElement>(null);
  const [pages, setPages] = useState<number[][]>([items.map((_, i) => i)]);
  const breaks = items.map((it) => (it.breakAfter ? "1" : "0")).join("");

  useLayoutEffect(() => {
    const body = measure.current?.querySelector<HTMLElement>("[data-page-body]");
    if (!body) return;
    const flow = () => {
      const css = getComputedStyle(body);
      const cap = body.clientHeight - parseFloat(css.paddingTop) - parseFloat(css.paddingBottom);
      const gap = parseFloat(css.rowGap) || 0;
      const out: number[][] = [[]];
      let used = 0;
      Array.from(body.children).forEach((el, i) => {
        const h = (el as HTMLElement).offsetHeight;
        const cur = out[out.length - 1]!;
        const need = cur.length ? used + gap + h : h;
        if (cur.length && need > cap) { out.push([i]); used = h; } else { cur.push(i); used = need; }
        if (breaks[i] === "1" && i < body.children.length - 1) { out.push([]); used = 0; }
      });
      const next = out.filter((p, i) => p.length || i === 0);
      setPages((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
    };
    flow();
    const ro = new ResizeObserver(flow);
    Array.from(body.children).forEach((el) => ro.observe(el));
    return () => ro.disconnect();
  });

  const n = Math.max(1, pages.length);
  return (
    <div className="relative flex flex-col gap-6">
      <div ref={measure} aria-hidden inert className="pointer-events-none invisible absolute top-0 left-0">
        <PageFrame fixed date={date} signers={signers} bodyClassName={cn(bodyClassName, "overflow-hidden")} page={{ no: 1, of: 1 }}>
          {items.map((it) => <div key={it.key}>{it.node}</div>)}
        </PageFrame>
      </div>
      {pages.map((idx, p) => (
        <PageFrame key={p} fixed date={date} signers={signers} bodyClassName={bodyClassName} page={{ no: p + 1, of: n }}>
          {idx.map((i) => (items[i] ? <div key={items[i]!.key}>{items[i]!.node}</div> : null))}
        </PageFrame>
      ))}
    </div>
  );
}
