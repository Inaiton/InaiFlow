"use client";

import { normalizeBlocks } from "../../lib/blocks";
import { renderBlock } from "../blocks/BlockView";
import { PageFrame } from "../blocks/PageFrame";

const PAGE_W = 794; // A4 at 96 dpi
const PAGE_H = 1123;

/** Miniature, non-interactive A4 rendering of a template (cards on the templates page). */
export function TemplateThumb({ schema, width = 168 }: { schema: unknown; width?: number }) {
  const scale = width / PAGE_W;
  const blocks = normalizeBlocks(schema);
  return (
    <div aria-hidden className="pointer-events-none relative overflow-hidden rounded-md ring-1 ring-line" style={{ width, height: PAGE_H * scale }}>
      <div className="absolute top-0 left-0 origin-top-left" style={{ width: PAGE_W, height: PAGE_H, transform: `scale(${scale})` }}>
        <PageFrame className="h-full shadow-none ring-0">
          {blocks.map((b) => <div key={b.id}>{renderBlock(b)}</div>)}
        </PageFrame>
      </div>
    </div>
  );
}
