import type { WorkflowGraph } from "./graph";

const FORWARD = new Set(["PASS", "DEFAULT", "REJECT"]);

export interface StepLayout {
  /** "1", "2", "3.1", "3.2" … by level from start to finish; parallel steps on one level get .1, .2 left to right. */
  numbers: Map<string, string>;
  /** Rows of node ids, top to bottom, each ordered left to right. */
  rows: string[][];
}

/**
 * Level = longest forward path from a start (rework loops ignored), so a merge step sits below both branches.
 * Steps sharing a level are ordered by where the designer placed them (x), which keeps branches in lanes.
 */
export function stepLayout(g: WorkflowGraph): StepLayout {
  const ids = g.nodes.map((n) => n.id);
  const known = new Set(ids);
  const preds = new Map<string, string[]>(ids.map((id) => [id, []]));
  const outs = new Map<string, string[]>(ids.map((id) => [id, []]));
  for (const e of g.edges) {
    if (!FORWARD.has(e.branch) || !known.has(e.source) || !known.has(e.target) || e.source === e.target) continue;
    outs.get(e.source)!.push(e.target);
    preds.get(e.target)!.push(e.source);
  }
  // Kahn order; nodes stuck in a forward cycle are appended so every node still gets a level.
  const indeg = new Map(ids.map((id) => [id, preds.get(id)!.length]));
  const queue = ids.filter((id) => indeg.get(id) === 0);
  const order: string[] = [];
  while (queue.length) {
    const id = queue.shift()!;
    order.push(id);
    for (const t of outs.get(id)!) {
      indeg.set(t, indeg.get(t)! - 1);
      if (indeg.get(t) === 0) queue.push(t);
    }
  }
  for (const id of ids) if (!order.includes(id)) order.push(id);
  const level = new Map<string, number>();
  for (const id of order) level.set(id, Math.max(0, ...preds.get(id)!.filter((p) => level.has(p)).map((p) => level.get(p)! + 1)));

  const x = new Map(g.nodes.map((n) => [n.id, Number(n.position.x) || 0]));
  const rows: string[][] = [];
  for (const id of order) (rows[level.get(id)!] ??= []).push(id);
  const compact = rows.filter(Boolean).map((r) => r.sort((a, b) => x.get(a)! - x.get(b)!));
  const numbers = new Map<string, string>();
  compact.forEach((row, i) => row.forEach((id, j) => numbers.set(id, row.length > 1 ? `${i + 1}.${j + 1}` : String(i + 1))));
  return { numbers, rows: compact };
}
