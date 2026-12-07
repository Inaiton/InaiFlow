"use client";

import { useRef, useState, type PointerEvent } from "react";
import { cn } from "@/lib/utils";
import { groupRuns, tableColumns, tableGroups, tableRows, tableWidths, type ReportBlock } from "../../lib/blocks";

const cell = "border border-line px-2 py-1.5 text-left align-top break-words";
const MIN_W = 4; // % — narrowest a column can be dragged

/**
 * Table block: optional merged group headings (e.g. "Observations" over readings 1–5) and fixed column widths.
 * With `onChange` (designer) the column borders can be dragged to resize; widths are saved as percentages.
 */
export function TableView({ b, onChange }: { b: ReportBlock; onChange?: (data: unknown) => void }) {
  const cols = tableColumns(b);
  const rows = tableRows(b);
  const groups = tableGroups(b);
  const saved = tableWidths(b);
  const [live, setLive] = useState<{ i: number; w: number[] } | null>(null); // widths while dragging border i
  const widths = live?.w ?? saved;
  const runs = groupRuns(groups);
  const grouped = runs.some((r) => r.label);
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ i: number; x: number; w: number[]; px: number } | null>(null);

  const down = (i: number) => (e: PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { i, x: e.clientX, w: widths, px: box.current?.getBoundingClientRect().width || 1 };
    setLive({ i, w: widths });
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    const delta = ((e.clientX - d.x) / d.px) * 100;
    const pair = d.w[d.i]! + d.w[d.i + 1]!;
    const left = Math.min(pair - MIN_W, Math.max(MIN_W, d.w[d.i]! + delta));
    setLive({ i: d.i, w: d.w.map((w, j) => (j === d.i ? left : j === d.i + 1 ? pair - left : w)) });
  };
  const up = () => {
    if (drag.current && live && onChange) onChange({ ...(b.data as object), widths: live.w.map((w) => Math.round(w * 10) / 10) });
    drag.current = null;
    setLive(null);
  };

  return (
    <div ref={box} className="relative">
      <table className="w-full table-fixed border-collapse">
        <colgroup>{widths.map((w, i) => <col key={i} style={{ width: `${w}%` }} />)}</colgroup>
        <thead>
          {grouped ? (
            <>
              <tr>
                {runs.map((r) => (r.label
                  ? <th key={r.start} colSpan={r.span} className={cn(cell, "bg-canvas text-center font-semibold")}>{r.label}</th>
                  : <th key={r.start} rowSpan={2} className={cn(cell, "bg-canvas align-middle font-semibold")}>{cols[r.start]}</th>))}
              </tr>
              <tr>
                {runs.filter((r) => r.label).flatMap((r) => cols.slice(r.start, r.start + r.span).map((c, k) => (
                  <th key={r.start + k} className={cn(cell, "bg-canvas text-center font-medium")}>{c}</th>
                )))}
              </tr>
            </>
          ) : (
            <tr>{cols.map((c, i) => <th key={i} className={cn(cell, "bg-canvas font-semibold")}>{c}</th>)}</tr>
          )}
        </thead>
        <tbody>{rows.map((r, i) => <tr key={i}>{cols.map((_, j) => <td key={j} className={cell}>{r[j] ?? ""}</td>)}</tr>)}</tbody>
      </table>
      {onChange ? widths.slice(0, -1).map((_, i) => {
        const at = widths.slice(0, i + 1).reduce((a, w) => a + w, 0);
        return (
          <div key={i} role="separator" aria-orientation="vertical" aria-label={`Resize column ${i + 1}`} title="Drag to resize"
            draggable={false} onDragStart={(e) => { e.preventDefault(); e.stopPropagation(); }}
            onPointerDown={down(i)} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onClick={(e) => e.stopPropagation()}
            className="group/rs absolute inset-y-0 z-[2] -ml-1.5 flex w-3 cursor-col-resize justify-center" style={{ left: `${at}%` }}>
            <span className={cn("w-0.5 bg-primary opacity-0 transition-opacity group-hover/rs:opacity-100", live?.i === i && "opacity-100")} />
          </div>
        );
      }) : null}
    </div>
  );
}
