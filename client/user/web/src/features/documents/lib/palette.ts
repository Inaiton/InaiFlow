import {
  CheckSquare, Columns3, Gauge, Heading1, Heading2, Heading3, Image as ImageIcon, LayoutList, ListChecks, Minus, PenLine, Pilcrow, ScissorsLineDashed,
  Camera, ClipboardList, Factory, NotebookPen, type LucideIcon,
} from "lucide-react";
import { cloneBlock, emptyBlock, type ReportBlock } from "./blocks";
import { runDetailBlocks } from "./run-details";

/** One thing you can drag from the designer palette: a single element or a ready-made group of blocks. */
export interface PaletteItem {
  key: string;
  label: string;
  hint: string;
  icon: LucideIcon;
  make: () => ReportBlock[];
}

const one = (b: ReportBlock) => () => [b].map(cloneBlock);
const many = (...bs: ReportBlock[]) => () => bs.map(cloneBlock);
const h = (text: string, level: 1 | 2 | 3) => ({ ...emptyBlock("heading"), data: { text, level } });

export const ELEMENTS: { group: string; items: PaletteItem[] }[] = [
  {
    group: "Text",
    items: [
      { key: "title", label: "Title", hint: "Report name", icon: Heading1, make: one(h("Report title", 1)) },
      { key: "heading", label: "Heading", hint: "Section heading", icon: Heading2, make: one(h("Section", 2)) },
      { key: "sub", label: "Sub-heading", hint: "Smaller heading", icon: Heading3, make: one(h("Sub-section", 3)) },
      { key: "paragraph", label: "Paragraph", hint: "Free text, can hold {{fields}}", icon: Pilcrow, make: one(emptyBlock("paragraph")) },
    ],
  },
  {
    group: "Data",
    items: [
      { key: "kv", label: "Details", hint: "Label → value rows", icon: LayoutList, make: one(emptyBlock("kv")) },
      { key: "table", label: "Table", hint: "Columns and rows", icon: Columns3, make: one(emptyBlock("table")) },
      { key: "qc", label: "QC readings", hint: "Filled from the run step", icon: Gauge, make: one(emptyBlock("qc_table")) },
      { key: "checklist", label: "Checklist", hint: "Tick boxes", icon: CheckSquare, make: one(emptyBlock("checklist")) },
    ],
  },
  {
    group: "Layout",
    items: [
      { key: "image", label: "Image", hint: "Photo or drawing", icon: ImageIcon, make: one(emptyBlock("image")) },
      { key: "signature", label: "Signatures", hint: "Extra signers (footer already has the approvals)", icon: PenLine, make: one(emptyBlock("signature")) },
      { key: "divider", label: "Divider", hint: "Horizontal line", icon: Minus, make: one(emptyBlock("divider")) },
      { key: "page_break", label: "Page break", hint: "Start a new page", icon: ScissorsLineDashed, make: one(emptyBlock("page_break")) },
    ],
  },
];

/** Ready-made sections: common report parts in one drop. */
export const SECTIONS: PaletteItem[] = [
  { key: "s-run", label: "Run details", hint: "Compact item & process grid, filled from the run", icon: Factory, make: () => runDetailBlocks(true) },
  { key: "s-details", label: "Report details", hint: "No., date, item, prepared by", icon: ClipboardList,
    make: many({ ...emptyBlock("kv"), data: { rows: [{ label: "Report no.", value: "" }, { label: "Date", value: "{{today}}" }, { label: "Item", value: "{{item.name}}" }, { label: "Prepared by", value: "" }] } }) },
  { key: "s-inspection", label: "Inspection results", hint: "Heading + QC readings + result", icon: Gauge,
    make: many(h("Inspection results", 2), emptyBlock("qc_table"), { ...emptyBlock("paragraph"), data: { text: "Result: {{step.result}}" } }) },
  { key: "s-readings", label: "Observation readings", hint: "Parameter, spec, readings 1–5, result", icon: Gauge,
    make: many(h("Observations", 2), {
      ...emptyBlock("table"),
      data: {
        columns: ["Parameter", "Specification", "1", "2", "3", "4", "5", "Result"],
        groups: ["", "", "Observations", "Observations", "Observations", "Observations", "Observations", ""],
        widths: [20, 16, 9, 9, 9, 9, 9, 19],
        rows: [Array(8).fill(""), Array(8).fill(""), Array(8).fill("")],
      },
    }) },
  { key: "s-checklist", label: "Checklist with remarks", hint: "Tick list + remarks table", icon: ListChecks,
    make: many(h("Checklist", 2), emptyBlock("checklist"), { ...emptyBlock("table"), data: { columns: ["Point", "Remark"], rows: [["", ""]] } }) },
  { key: "s-observations", label: "Observations", hint: "Heading + notes", icon: NotebookPen,
    make: many(h("Observations", 2), emptyBlock("paragraph")) },
  { key: "s-photo", label: "Photo evidence", hint: "Heading + image", icon: Camera,
    make: many(h("Photo evidence", 3), emptyBlock("image")) },
  { key: "s-actions", label: "Action plan", hint: "Action, owner, date, status", icon: ClipboardList,
    make: many(h("Actions", 3), { ...emptyBlock("table"), data: { columns: ["Action", "Owner", "Target date", "Status"], rows: [["", "", "", ""]] } }) },
];

export const PALETTE_BY_KEY = new Map([...ELEMENTS.flatMap((g) => g.items), ...SECTIONS].map((p) => [p.key, p]));
export const DRAG_NEW = "application/x-inaiflow-palette";
export const DRAG_MOVE = "application/x-inaiflow-block";
