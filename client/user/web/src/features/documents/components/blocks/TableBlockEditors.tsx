"use client";

import { ArrowLeft, ArrowRight, Plus, X } from "lucide-react";
import { Button, Input } from "@/components/ui";
import { cn } from "@/lib/utils";
import { qcRows, tableColumns, tableGroups, tableRows, text, type QcRow } from "../../lib/blocks";
import type { EditorProps } from "./SimpleBlockEditors";

/**
 * Table settings: columns (optional group heading → merged header row, e.g. "Observations" over 1–5), cells, widths.
 * Column widths are dragged on the page in the designer; here they can be reset.
 */
export function TableEditor({ block, onChange }: EditorProps) {
  const cols = tableColumns(block);
  const rows = tableRows(block);
  const groups = tableGroups(block);
  const base = (block.data && typeof block.data === "object" ? block.data : {}) as Record<string, unknown>;
  const hasWidths = Array.isArray(base.widths);
  const save = (p: { columns?: string[]; rows?: string[][]; groups?: string[]; widths?: number[] | undefined }) => {
    const next = { ...base, columns: cols, rows, groups, ...p };
    if ("columns" in p && !("widths" in p)) delete next.widths; // column set changed → back to equal widths
    if ("widths" in p && !p.widths) delete next.widths;
    onChange(next);
  };
  const removeCol = (i: number) => save({ columns: cols.filter((_, j) => j !== i), groups: groups.filter((_, j) => j !== i), rows: rows.map((r) => r.filter((_, j) => j !== i)) });
  const moveCol = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    const swap = <T,>(xs: T[]) => { const n = [...xs]; [n[i], n[j]] = [n[j]!, n[i]!]; return n; };
    save({ columns: swap(cols), groups: swap(groups), rows: rows.map((r) => swap(cols.map((_, k) => r[k] ?? ""))) });
  };
  const addCols = (n: number, group = "") => save({
    columns: [...cols, ...Array.from({ length: n }, (_, k) => (group ? String(k + 1) : `Column ${cols.length + k + 1}`))],
    groups: [...groups, ...Array.from({ length: n }, () => group)],
    rows: rows.map((r) => [...cols.map((_, k) => r[k] ?? ""), ...Array.from({ length: n }, () => "")]),
  });

  return (
    <div className="flex flex-col gap-3">
      <section aria-label="Columns" className="flex flex-col gap-1.5">
        <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_auto] gap-1.5 text-[11px] font-semibold tracking-wide text-fg-muted uppercase">
          <span>Group heading</span><span>Column</span><span className="w-[84px]" />
        </div>
        {cols.map((c, i) => (
          <div key={i} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_auto] items-center gap-1.5">
            <Input aria-label={`Group heading for column ${i + 1}`} placeholder="—" value={groups[i] ?? ""} onChange={(e) => save({ groups: groups.map((g, j) => (j === i ? e.target.value : g)) })} />
            <Input aria-label={`Column ${i + 1}`} className="font-semibold" value={c} onChange={(e) => save({ columns: cols.map((x, j) => (j === i ? e.target.value : x)), widths: base.widths as number[] | undefined })} />
            <span className="flex w-[84px]">
              <Button size="icon-sm" variant="ghost" aria-label={`Move column ${i + 1} left`} disabled={i === 0} onClick={() => moveCol(i, -1)}><ArrowLeft /></Button>
              <Button size="icon-sm" variant="ghost" aria-label={`Move column ${i + 1} right`} disabled={i === cols.length - 1} onClick={() => moveCol(i, 1)}><ArrowRight /></Button>
              <Button size="icon-sm" variant="ghost" aria-label={`Remove column ${i + 1}`} disabled={cols.length === 1} onClick={() => removeCol(i)}><X /></Button>
            </span>
          </div>
        ))}
        <p className="m-0 text-[11.5px] text-fg-muted">Give side-by-side columns the same group heading to put one heading over them.</p>
        <div className="flex flex-wrap gap-1">
          <Button size="sm" variant="ghost" onClick={() => addCols(1)}><Plus /> Column</Button>
          <Button size="sm" variant="ghost" onClick={() => addCols(5, "Readings")}><Plus /> 5 readings under a heading</Button>
          {hasWidths ? <Button size="sm" variant="ghost" onClick={() => save({ widths: undefined })}>Equal widths</Button> : null}
        </div>
      </section>
      <section aria-label="Rows" className="flex flex-col gap-1.5">
        <span className="text-[11px] font-semibold tracking-wide text-fg-muted uppercase">Rows</span>
        <div className="overflow-x-auto pb-1">
          <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${cols.length}, minmax(84px, 1fr)) 32px` }}>
            {cols.map((c, i) => <span key={`h${i}`} className="truncate text-[11.5px] font-medium text-fg-2">{c}</span>)}
            <span />
            {rows.map((r, i) => (
              <div key={`r${i}`} className="contents">
                {cols.map((_, j) => <Input key={j} aria-label={`Row ${i + 1} ${cols[j]}`} value={r[j] ?? ""} onChange={(e) => save({ rows: rows.map((x, k) => (k === i ? cols.map((__, m) => (m === j ? e.target.value : (x[m] ?? ""))) : x)), widths: base.widths as number[] | undefined })} />)}
                <Button size="icon-sm" variant="ghost" aria-label={`Remove row ${i + 1}`} onClick={() => save({ rows: rows.filter((_, k) => k !== i), widths: base.widths as number[] | undefined })}><X /></Button>
              </div>
            ))}
          </div>
        </div>
        <Button size="sm" variant="ghost" className="self-start" onClick={() => save({ rows: [...rows, cols.map(() => "")], widths: base.widths as number[] | undefined })}><Plus /> Row</Button>
      </section>
    </div>
  );
}

/** QC readings table: nominal-filled values stay editable; typing a real reading clears the AUTO tag. */
export function QcTableEditor({ block, onChange }: EditorProps) {
  const rows = qcRows(block);
  const base = (block.data && typeof block.data === "object" ? block.data : {}) as Record<string, unknown>;
  const save = (r: QcRow[]) => onChange({ ...base, rows: r });
  const patch = (i: number, p: Partial<QcRow>) => save(rows.map((r, j) => (j === i ? { ...r, ...p } : r)));
  if (rows.length === 0 && text(block)) return <p className="m-0 text-xs text-fg-muted">Readings come from the linked step ({text(block)}). Add rows to type them yourself.</p>;
  return (
    <div className="flex flex-col gap-1.5 overflow-x-auto">
      <div className="grid min-w-[560px] grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)_90px_32px] gap-1.5 text-[11px] font-semibold tracking-wide text-fg-muted uppercase">
        <span>Parameter</span><span>Spec</span><span>Observed</span><span>Result</span><span />
      </div>
      {rows.map((r, i) => (
        <div key={i} className="grid min-w-[560px] grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)_90px_32px] items-center gap-1.5">
          <Input aria-label="Parameter" value={r.parameter} onChange={(e) => patch(i, { parameter: e.target.value })} />
          <Input aria-label="Spec" value={r.spec} onChange={(e) => patch(i, { spec: e.target.value })} />
          <div className="relative">
            <Input aria-label={`Observed ${r.parameter}`} className={cn(r.auto && "pr-14 text-fg-muted")} value={r.observed} onChange={(e) => patch(i, { observed: e.target.value, auto: false })} />
            {r.auto ? <span className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 rounded bg-sky-tint px-1 text-[10px] font-semibold text-sky-text">AUTO</span> : null}
          </div>
          <select aria-label="Result" value={r.result} onChange={(e) => patch(i, { result: e.target.value })} className={cn("h-10 rounded-lg border border-line bg-surface px-2 text-[13px]", r.result === "Fail" && "text-danger-text", r.result === "Pass" && "text-success-text")}>
            <option value="">—</option><option>Pass</option><option>Fail</option>
          </select>
          <Button size="icon-sm" variant="ghost" aria-label="Remove reading" onClick={() => save(rows.filter((_, j) => j !== i))}><X /></Button>
        </div>
      ))}
      <Button size="sm" variant="ghost" className="self-start" onClick={() => save([...rows, { parameter: "", spec: "", observed: "", auto: false, result: "" }])}><Plus /> Reading</Button>
    </div>
  );
}
