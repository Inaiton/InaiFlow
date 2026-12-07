"use client";

import { Check, Square } from "lucide-react";
import { Fragment, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { checkItems, imageData, kvPaired, kvRows, level, qcRows, signatureRoles, text, type ReportBlock } from "../../lib/blocks";
import { ImageFromDoc } from "./ImageFromDoc";
import { TableView } from "./TableView";
import { A4Viewport } from "./A4Viewport";
import { PagedDocument, type Signer } from "./PageFrame";

/** Read-only rendering of report blocks as React elements (never raw HTML), on a framed A4 sheet. */
export function BlockView({ blocks, className, stamps, date, signers }: { blocks: ReportBlock[]; className?: string; stamps?: Record<string, string | null>; date?: string | null; signers?: Signer[] }) {
  return (
    <A4Viewport className="rounded-lg bg-canvas">
      <PagedDocument date={date} bodyClassName={className} signers={signers}
        items={blocks.length === 0 ? [{ key: "empty", node: <p className="m-0 text-fg-muted">This page is empty.</p> }]
          : blocks.map((b) => ({ key: b.id, breakAfter: b.type === "page_break", node: b.type === "page_break" ? null : renderBlock(b, stamps) }))} />
    </A4Viewport>
  );
}

const cell = "border border-line px-2 py-1.5 text-left align-top";

/** `onChange` (designer only) makes inline tweaks possible, e.g. dragging table column borders. */
export function renderBlock(b: ReportBlock, stamps?: Record<string, string | null>, onChange?: (data: unknown) => void): ReactNode {
  switch (b.type) {
    case "heading": {
      const l = level(b);
      const cls = l === 1 ? "text-lg font-bold" : l === 2 ? "text-base font-semibold uppercase tracking-wide" : "text-[13.5px] font-semibold";
      return <p className={cn("m-0", cls)}>{text(b) || " "}</p>;
    }
    case "paragraph":
      return <p className="m-0 whitespace-pre-wrap text-fg-2">{text(b)}</p>;
    case "kv":
      if (kvPaired(b)) {
        const rows = kvRows(b);
        const pairs = Array.from({ length: Math.ceil(rows.length / 2) }, (_, i) => rows.slice(i * 2, i * 2 + 2));
        return (
          <table className="w-full table-fixed border-collapse text-[12px]"><tbody>
            {pairs.map((p, i) => (
              <tr key={i}>{[0, 1].map((k) => <Fragment key={k}><th className={cn(cell, "w-[17%] bg-canvas py-1 font-medium")}>{p[k]?.label}</th><td className={cn(cell, "py-1")}>{p[k]?.value}</td></Fragment>)}</tr>
            ))}
          </tbody></table>
        );
      }
      return (
        <table className="w-full border-collapse"><tbody>
          {kvRows(b).map((r, i) => <tr key={i}><th className={cn(cell, "w-1/3 bg-canvas font-medium")}>{r.label}</th><td className={cell}>{r.value}</td></tr>)}
        </tbody></table>
      );
    case "table":
      return <TableView b={b} onChange={onChange} />;
    case "qc_table": {
      const rows = qcRows(b);
      if (rows.length === 0) return <p className="m-0 whitespace-pre-wrap text-fg-2">{text(b) || "QC readings appear here once the step is recorded."}</p>;
      return (
        <div className="flex flex-col gap-1">
          <table className="w-full border-collapse">
            <thead><tr>{["#", "Parameter", "Spec", "Observed", "Result"].map((h) => <th key={h} className={cn(cell, "bg-canvas font-semibold")}>{h}</th>)}</tr></thead>
            <tbody>{rows.map((r, i) => (
              <tr key={i}>
                <td className={cell}>{i + 1}</td><td className={cell}>{r.parameter}</td><td className={cell}>{r.spec}</td>
                <td className={cell}>{r.observed}{r.auto ? <span className="ml-1.5 rounded bg-sky-tint px-1 text-[10px] font-semibold text-sky-text">AUTO</span> : null}</td>
                <td className={cn(cell, /fail|out/i.test(r.result) ? "text-danger-text" : /pass/i.test(r.result) ? "text-success-text" : "")}>{r.result}</td>
              </tr>
            ))}</tbody>
          </table>
          {rows.some((r) => r.auto) ? <p className="m-0 text-[11px] text-fg-muted">AUTO = not measured · filled with the nominal spec value (Quick QC).</p> : null}
        </div>
      );
    }
    case "checklist":
      return (
        <ul className="m-0 flex list-none flex-col gap-1 p-0">
          {checkItems(b).map((c, i) => <li key={i} className="flex items-center gap-2">{c.checked ? <Check className="size-4 text-success" /> : <Square className="size-4 text-fg-faint" />}{c.label}</li>)}
        </ul>
      );
    case "signature":
      return (
        <div className="grid gap-4 pt-6" style={{ gridTemplateColumns: `repeat(${Math.max(1, signatureRoles(b).length)}, minmax(0, 1fr))` }}>
          {signatureRoles(b).map((r) => (
            <div key={r} className="flex flex-col gap-1 border-t border-fg-3 pt-1.5 text-[12px]">
              <span className="font-medium">{r}</span>
              {stamps?.[r] ? <span className="text-fg-muted">{stamps[r]}</span> : null}
            </div>
          ))}
        </div>
      );
    case "image": {
      const { documentId, caption } = imageData(b);
      return <figure className="m-0 flex flex-col items-center gap-1">{documentId ? <ImageFromDoc documentId={documentId} alt={caption} /> : <span className="text-fg-faint">No image chosen</span>}{caption ? <figcaption className="text-[11.5px] text-fg-muted">{caption}</figcaption> : null}</figure>;
    }
    case "divider":
      return <hr className="my-1 border-line" />;
    case "page_break":
      return <div className="my-2 border-t-2 border-dashed border-line text-center text-[10px] text-fg-faint">page break</div>;
    default:
      return <p className="m-0 text-fg-muted">{text(b)}</p>;
  }
}
