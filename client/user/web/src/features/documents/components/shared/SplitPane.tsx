"use client";

import { useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { Sheet, SheetContent } from "@/components/ui";
import { setPref, usePref } from "@/core/prefs";
import { cn } from "@/lib/utils";

const MIN = 200;
const MAX = 520;
const clamp = (w: number) => Math.min(MAX, Math.max(MIN, w));

/** Height from this element's top to the bottom of the viewport (both panes then scroll on their own). */
export function useFillHeight() {
  const ref = useRef<HTMLDivElement>(null);
  const [h, setH] = useState<number | null>(null);
  useLayoutEffect(() => {
    const fit = () => {
      const el = ref.current;
      if (el) setH(Math.max(420, window.innerHeight - (el.getBoundingClientRect().top + window.scrollY) - 16));
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);
  return [ref, h] as const;
}

/**
 * Two panes pinned to the bottom of the screen. Desktop: the divider drags (or arrow keys) to resize the left
 * pane; the width is remembered. Below `lg` the left pane becomes a drawer (`mobileOpen`).
 */
export function SplitPane({ left, right, leftTitle, mobileOpen, onMobileOpenChange }: {
  left: ReactNode; right: ReactNode; leftTitle: string; mobileOpen: boolean; onMobileOpenChange: (o: boolean) => void;
}) {
  const [ref, height] = useFillHeight();
  const stored = clamp(Number(usePref("docsPaneWidth")) || 280);
  const [live, setLive] = useState<number | null>(null); // width while dragging
  const width = live ?? stored;
  const dragging = live !== null;
  const start = useRef({ x: 0, w: 0 });
  const save = (w: number) => setPref("docsPaneWidth", String(w));
  const onDown = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    start.current = { x: e.clientX, w: width };
    setLive(width);
  };
  const onMove = (e: PointerEvent<HTMLDivElement>) => { if (dragging) setLive(clamp(start.current.w + e.clientX - start.current.x)); };
  const onUp = () => { if (dragging) { save(width); setLive(null); } };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); save(clamp(width + (e.key === "ArrowLeft" ? -24 : 24))); }
  };

  return (
    <div ref={ref} className={cn("flex min-h-0 gap-0", dragging && "cursor-col-resize select-none")} style={height ? { height } : undefined}>
      <aside aria-label={leftTitle} className="hidden min-h-0 flex-none flex-col overflow-y-auto rounded-xl border border-line bg-surface p-3 lg:flex" style={{ width }}>
        {left}
      </aside>
      <div role="separator" aria-orientation="vertical" aria-label={`Resize ${leftTitle.toLowerCase()}`} aria-valuemin={MIN} aria-valuemax={MAX} aria-valuenow={width}
        tabIndex={0} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onKeyDown={onKey} onDoubleClick={() => save(280)}
        className="group hidden w-3 flex-none cursor-col-resize items-center justify-center outline-none lg:flex">
        <span className={cn("h-10 w-1 rounded-full bg-line-strong transition-colors group-hover:bg-primary group-focus-visible:bg-primary", dragging && "bg-primary")} />
      </div>
      <section className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-xl border border-line bg-surface">{right}</section>
      <Sheet open={mobileOpen} onOpenChange={onMobileOpenChange}>
        <SheetContent title={leftTitle} side="left" width={320}>{left}</SheetContent>
      </Sheet>
    </div>
  );
}
