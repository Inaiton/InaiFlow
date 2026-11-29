"use client";

import { Lock } from "lucide-react";
import type { Schemas } from "@/core/api/types";
import { cmp, formatQty } from "@/core/money";
import { cn } from "@/lib/utils";
import type { WorkflowGraph } from "../../lib/graph";
import type { StepLayout } from "../../lib/step-numbers";

type Step = Schemas["StepOut"];

const W = 210;
const H = 76;
const GAP_X = 36;
const GAP_Y = 44;
const PAD = 16;
const GUTTER = 44; // right-hand lane for rework loops, so they never cross a card

const TONE: Record<string, string> = {
  PASSED: "border-success/45 bg-success-tint",
  LOCKED: "border-teal/45 bg-teal-tint",
  ACTIVE: "border-sky/60 bg-sky-tint",
  REJECTED: "border-danger-line bg-danger-tint",
  SKIPPED: "border-violet/45 bg-violet-tint",
  PENDING: "border-line bg-surface",
};
const DOT: Record<string, string> = { PASSED: "bg-success", LOCKED: "bg-teal", ACTIVE: "bg-sky", REJECTED: "bg-danger", SKIPPED: "bg-violet", PENDING: "bg-fg-faint" };
const WORD: Record<string, string> = { PASSED: "Done", LOCKED: "Signed off", ACTIVE: "Running", REJECTED: "Rejected", SKIPPED: "Skipped", PENDING: "Waiting" };

/**
 * Fixed, read-only step map: one row per level, parallel steps side by side, generated from the workflow.
 * Nothing moves; the box scrolls when the flow is taller or wider than the page.
 */
export function StepFlow({ graph, layout, steps, selectedNodeId, onPick }: {
  graph: WorkflowGraph; layout: StepLayout; steps: Step[]; selectedNodeId: string | null; onPick: (nodeId: string) => void;
}) {
  const byNode = new Map(steps.map((s) => [s.node_id, s]));
  const lanes = Math.max(1, ...layout.rows.map((r) => r.length));
  const cardsW = PAD * 2 + lanes * W + (lanes - 1) * GAP_X;
  const width = cardsW + GUTTER;
  const height = PAD * 2 + layout.rows.length * H + (layout.rows.length - 1) * GAP_Y;
  const pos = new Map<string, { x: number; y: number }>();
  layout.rows.forEach((row, i) => {
    const rowW = row.length * W + (row.length - 1) * GAP_X;
    const left = (cardsW - rowW) / 2;
    row.forEach((id, j) => pos.set(id, { x: left + j * (W + GAP_X), y: PAD + i * (H + GAP_Y) }));
  });

  const paths = graph.edges.flatMap((e): { id: string; d: string; kind: "pass" | "reject" | "rework" }[] => {
    const a = pos.get(e.source);
    const b = pos.get(e.target);
    if (!a || !b || e.source === e.target) return [];
    const back = b.y <= a.y; // rework loop: drawn up the right-hand side
    if (back) {
      // out of the card's bottom, along the gap below its row, up the gutter, along the gap above the target, down in
      const sx = a.x + W - 18, ya = a.y + H + GAP_Y / 3, tx = b.x + W - 18, yb = b.y - GAP_Y / 3, lane = cardsW + GUTTER / 2 - 4;
      return [{ id: e.id, d: `M${sx},${a.y + H} L${sx},${ya} L${lane},${ya} L${lane},${yb} L${tx},${yb} L${tx},${b.y - 6}`, kind: "rework" as const }];
    }
    const x1 = a.x + W / 2, y1 = a.y + H, x2 = b.x + W / 2, y2 = b.y - 6, mid = (y1 + y2) / 2;
    const d = x1 === x2 ? `M${x1},${y1} L${x2},${y2}` : `M${x1},${y1} C${x1},${mid} ${x2},${mid} ${x2},${y2}`;
    return [{ id: e.id, d, kind: e.branch === "REJECT" ? ("reject" as const) : ("pass" as const) }];
  });

  return (
    <div className="h-[min(62vh,600px)] overflow-auto bg-canvas" role="group" aria-label="Workflow steps">
      <div className="relative mx-auto" style={{ width, height }}>
        <svg className="pointer-events-none absolute inset-0" width={width} height={height} aria-hidden>
          <defs>
            {(["pass", "reject", "rework"] as const).map((k) => (
              <marker key={k} id={`arrow-${k}`} viewBox="0 0 10 10" refX="5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M0,0 L10,5 L0,10 z" className={k === "reject" ? "fill-danger" : k === "rework" ? "fill-warning" : "fill-line-strong"} />
              </marker>
            ))}
          </defs>
          {paths.map((p) => (
            <path key={p.id} d={p.d} fill="none" strokeWidth={1.75} markerEnd={`url(#arrow-${p.kind})`}
              strokeDasharray={p.kind === "pass" ? undefined : "5 4"}
              className={p.kind === "reject" ? "stroke-danger" : p.kind === "rework" ? "stroke-warning" : "stroke-line-strong"} />
          ))}
        </svg>
        {graph.nodes.map((n) => {
          const at = pos.get(n.id);
          const s = byNode.get(n.id);
          if (!at) return null;
          const status = s?.status ?? "PENDING";
          const on = n.id === selectedNodeId;
          const waiting = s && status === "ACTIVE" ? `${formatQty(s.input_qty)} in · ${formatQty(s.accepted_qty ?? "0")} ok` : null;
          const done = s?.executed_at && status !== "ACTIVE"
            ? `${formatQty(s.accepted_qty ?? "0")} ok${s.rejected_qty && cmp(s.rejected_qty, "0") > 0 ? ` · ${formatQty(s.rejected_qty)} rej` : ""}` : null;
          return (
            <button key={n.id} type="button" onClick={() => onPick(n.id)} aria-pressed={on}
              aria-label={`Step ${layout.numbers.get(n.id)}: ${n.label}, ${WORD[status]}`}
              className={cn("absolute flex items-center gap-2.5 rounded-xl border-2 px-2.5 text-left transition-shadow hover:shadow-md",
                TONE[status], on && "ring-2 ring-primary ring-offset-2 ring-offset-canvas")}
              style={{ left: at.x, top: at.y, width: W, height: H }}>
              <span className={cn("tabular grid h-9 min-w-9 flex-none place-items-center rounded-lg px-1 text-[13px] font-bold",
                on ? "bg-primary text-white" : "bg-surface text-fg shadow-xs")}>{layout.numbers.get(n.id)}</span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-[13px] font-semibold text-fg">{n.label}</span>
                <span className="flex items-center gap-1.5 truncate text-[11.5px] text-fg-muted">
                  <span className={cn("size-2 flex-none rounded-full", DOT[status])} />{WORD[status]}
                  {s?.is_locked ? <Lock className="size-3" aria-label="signed off" /> : null}
                </span>
                {waiting ?? done ? <span className="tabular truncate text-[11.5px] font-medium text-fg-2">{waiting ?? done}</span> : null}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
