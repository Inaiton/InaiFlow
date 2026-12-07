import type { Schemas } from "@/core/api/types";

/**
 * Structured report blocks (server seeds/doc_templates.py + export adapter). Block `data` is JSON
 * from the API, so every reader is defensive. Rendering is React-only — never inject HTML.
 */
export type ReportBlock = Schemas["ReportBlock"];

export type BlockType = "heading" | "paragraph" | "kv" | "table" | "qc_table" | "checklist" | "signature" | "image" | "divider" | "page_break";

export interface KvRow { label: string; value: string }
export interface QcRow { parameter: string; spec: string; observed: string; auto: boolean; result: string }
export interface CheckItem { label: string; checked: boolean }

export const BLOCK_LABELS: Record<BlockType, string> = {
  heading: "Heading",
  paragraph: "Paragraph",
  kv: "Details table",
  table: "Table",
  qc_table: "QC readings",
  checklist: "Checklist",
  signature: "Signatures",
  image: "Image",
  divider: "Divider",
  page_break: "Page break",
};

const rec = (d: unknown): Record<string, unknown> => (d && typeof d === "object" && !Array.isArray(d) ? (d as Record<string, unknown>) : {});
const str = (v: unknown): string => (typeof v === "string" ? v : typeof v === "number" || typeof v === "boolean" ? String(v) : "");
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

export const text = (b: ReportBlock) => str(rec(b.data).text);
export const level = (b: ReportBlock): 1 | 2 | 3 => {
  const l = Number(rec(b.data).level);
  return l === 1 || l === 3 ? l : 2;
};
export const kvRows = (b: ReportBlock): KvRow[] => arr(rec(b.data).rows).map((r) => ({ label: str(rec(r).label), value: str(rec(r).value) }));
/** Details shown two label/value pairs per row (compact). */
export const kvPaired = (b: ReportBlock) => rec(b.data).columns === 2;
export const tableColumns = (b: ReportBlock): string[] => arr(rec(b.data).columns).map(str);
export const tableRows = (b: ReportBlock): string[][] => arr(rec(b.data).rows).map((r) => arr(r).map(str));
/** Optional group heading per column ("" = none); adjacent equal names merge into one heading cell. */
export const tableGroups = (b: ReportBlock): string[] => {
  const g = arr(rec(b.data).groups).map(str);
  return tableColumns(b).map((_, i) => g[i] ?? "");
};
/** Column widths in % (sum 100); equal widths when unset or malformed. */
export function tableWidths(b: ReportBlock): number[] {
  const n = tableColumns(b).length;
  const w = arr(rec(b.data).widths).map(Number);
  if (!n) return [];
  if (w.length !== n || w.some((x) => !(x > 0))) return Array.from({ length: n }, () => 100 / n);
  const sum = w.reduce((a, x) => a + x, 0);
  return w.map((x) => (x / sum) * 100);
}
/** Header runs: consecutive columns sharing a non-empty group become one {label, start, span}; others span 1 with label "". */
export function groupRuns(groups: string[]): { label: string; start: number; span: number }[] {
  const out: { label: string; start: number; span: number }[] = [];
  groups.forEach((g, i) => {
    const last = out[out.length - 1];
    const label = g.trim();
    if (label && last && last.label === label && last.start + last.span === i) last.span += 1;
    else out.push({ label, start: i, span: 1 });
  });
  return out;
}
export const checkItems = (b: ReportBlock): CheckItem[] => arr(rec(b.data).items).map((i) => ({ label: str(rec(i).label), checked: rec(i).checked === true }));
export const signatureRoles = (b: ReportBlock): string[] => arr(rec(b.data).roles).map(str);
export const imageData = (b: ReportBlock) => ({ documentId: str(rec(b.data).document_id) || null, caption: str(rec(b.data).caption) });

/** QC rows: structured `rows` objects, or legacy `columns/rows` arrays; empty when only `text` exists. */
export function qcRows(b: ReportBlock): QcRow[] {
  return arr(rec(b.data).rows).map((r) => {
    if (Array.isArray(r)) return { parameter: str(r[0]), spec: str(r[1]), observed: str(r[2]), auto: /auto/i.test(str(r[3])), result: str(r[4] ?? r[3]) };
    const o = rec(r);
    return { parameter: str(o.parameter ?? o.label), spec: str(o.spec), observed: str(o.observed ?? o.value), auto: o.auto === true || o.auto_filled === true, result: str(o.result) };
  });
}

let seq = 0;
export const newBlockId = () => `b-${Date.now().toString(36)}-${(seq++).toString(36)}`;

export function emptyBlock(type: BlockType): ReportBlock {
  const id = newBlockId();
  switch (type) {
    case "heading": return { id, type, data: { text: "", level: 2 } };
    case "paragraph": return { id, type, data: { text: "" } };
    case "kv": return { id, type, data: { rows: [{ label: "", value: "" }] } };
    case "table": return { id, type, data: { columns: ["Column 1", "Column 2"], rows: [["", ""]] } };
    case "qc_table": return { id, type, data: { source: "step", rows: [] } };
    case "checklist": return { id, type, data: { items: [{ label: "", checked: false }] } };
    case "signature": return { id, type, data: { roles: ["Inspected by", "Approved by"] } };
    case "image": return { id, type, data: { document_id: null, caption: "" } };
    default: return { id, type, data: {} };
  }
}

/** Parse unknown JSON (`{blocks:[…]}` or `[…]`) into blocks with unique ids. */
export function normalizeBlocks(json: unknown): ReportBlock[] {
  const list = Array.isArray(json) ? json : arr(rec(json).blocks);
  const seen = new Set<string>();
  return list.flatMap((raw) => {
    const o = rec(raw);
    const type = str(o.type);
    if (!type) return [];
    let id = str(o.id) || newBlockId();
    if (seen.has(id)) id = newBlockId();
    seen.add(id);
    return [{ id, type, data: o.data ?? {} }];
  });
}

export type BlockAction =
  | { type: "replace"; blocks: ReportBlock[] }
  | { type: "add"; block: ReportBlock; afterId?: string | null }
  | { type: "remove"; id: string }
  | { type: "move"; id: string; dir: -1 | 1 }
  /** Drag & drop: put a new block (insert) or an existing one (moveTo) before position `index` (0…length). */
  | { type: "insert"; block: ReportBlock; index: number }
  | { type: "moveTo"; id: string; index: number }
  | { type: "update"; id: string; data: unknown };

export function blocksReducer(state: ReportBlock[], a: BlockAction): ReportBlock[] {
  switch (a.type) {
    case "replace":
      return a.blocks;
    case "add": {
      if (!a.afterId) return [...state, a.block];
      const i = state.findIndex((b) => b.id === a.afterId);
      if (i < 0) return [...state, a.block];
      return [...state.slice(0, i + 1), a.block, ...state.slice(i + 1)];
    }
    case "remove":
      return state.filter((b) => b.id !== a.id);
    case "move": {
      const i = state.findIndex((b) => b.id === a.id);
      const j = i + a.dir;
      if (i < 0 || j < 0 || j >= state.length) return state;
      const next = [...state];
      [next[i], next[j]] = [next[j]!, next[i]!];
      return next;
    }
    case "insert": {
      const i = Math.max(0, Math.min(a.index, state.length));
      return [...state.slice(0, i), a.block, ...state.slice(i)];
    }
    case "moveTo": {
      const from = state.findIndex((b) => b.id === a.id);
      if (from < 0) return state;
      const to = Math.max(0, Math.min(a.index > from ? a.index - 1 : a.index, state.length - 1)); // index counted before removal
      if (to === from) return state;
      const next = state.filter((b) => b.id !== a.id);
      next.splice(to, 0, state[from]!);
      return next;
    }
    case "update":
      return state.map((b) => (b.id === a.id ? { ...b, data: a.data } : b));
  }
}

/** Copy of a block with a fresh id (duplicate / presets). */
export const cloneBlock = (b: ReportBlock): ReportBlock => ({ ...b, id: newBlockId(), data: structuredClone(b.data ?? {}) });

/** Distinct `{{tokens}}` used anywhere in the blocks (for template builder hints). */
export function tokensIn(blocks: ReportBlock[]): string[] {
  const found = new Set<string>();
  const walk = (v: unknown) => {
    if (typeof v === "string") for (const m of v.matchAll(/\{\{\s*([\w.]+)\s*\}\}/g)) found.add(m[1]!);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") Object.values(v).forEach(walk);
  };
  blocks.forEach((b) => walk(b.data));
  return [...found].sort();
}
