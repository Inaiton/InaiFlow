"use client";

import { Maximize, Minus, Plus } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui";
import { cn } from "@/lib/utils";

export const A4_W = 794; // 210 mm at 96 dpi
export const A4_H = 1123; // 297 mm
const MIN = 0.25;
const MAX = 3;
const clamp = (z: number) => Math.min(MAX, Math.max(MIN, z));

/**
 * Shows a fixed-size A4 sheet (never reflows): scaled to fit the width by default, zoomable (buttons, Ctrl/⌘ + wheel,
 * trackpad or two-finger pinch) and pannable (scroll, drag the background, Space + drag, middle-button drag).
 * `fill` = take the parent's height and scroll inside; otherwise the height follows the scaled page.
 */
export function A4Viewport({ children, fill = false, className }: { children: ReactNode; fill?: boolean; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [zoom, setZoom] = useState<number | null>(null); // null = fit to width
  const fit = width ? clamp(Math.min(1.25, (width - 32) / A4_W)) : 1;
  const scale = zoom ?? fit;
  const anchor = useRef<{ x: number; y: number; from: number } | null>(null); // keep this point still while zooming
  const scaleRef = useRef(scale);
  useLayoutEffect(() => { scaleRef.current = scale; }, [scale]);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(e!.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  /** Zoom to `next`, keeping the viewport point (x, y) — default the centre — under the cursor. */
  const zoomTo = (next: number, x?: number, y?: number) => {
    const el = box.current;
    if (!el) return;
    anchor.current = { x: x ?? el.clientWidth / 2, y: y ?? el.clientHeight / 2, from: scaleRef.current };
    setZoom(clamp(next));
  };
  useLayoutEffect(() => {
    const el = box.current;
    const a = anchor.current;
    if (!el || !a) return;
    anchor.current = null;
    const r = scale / a.from;
    el.scrollLeft = (el.scrollLeft + a.x) * r - a.x;
    el.scrollTop = (el.scrollTop + a.y) * r - a.y;
  }, [scale]);

  // wheel + pinch need non-passive listeners to stop the browser zooming the whole page
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      zoomTo(scaleRef.current * Math.exp(-e.deltaY * 0.0025), e.clientX - rect.left, e.clientY - rect.top);
    };
    let pinch: { d: number; z: number } | null = null;
    const dist = (t: TouchList) => Math.hypot(t[0]!.clientX - t[1]!.clientX, t[0]!.clientY - t[1]!.clientY);
    const onTouchStart = (e: TouchEvent) => { if (e.touches.length === 2) pinch = { d: dist(e.touches), z: scaleRef.current }; };
    const onTouchMove = (e: TouchEvent) => {
      if (!pinch || e.touches.length !== 2) return;
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const cx = (e.touches[0]!.clientX + e.touches[1]!.clientX) / 2 - rect.left;
      const cy = (e.touches[0]!.clientY + e.touches[1]!.clientY) / 2 - rect.top;
      zoomTo(pinch.z * (dist(e.touches) / pinch.d), cx, cy);
    };
    const onTouchEnd = (e: TouchEvent) => { if (e.touches.length < 2) pinch = null; };
    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("touchstart", onTouchStart, { passive: true });
    el.addEventListener("touchmove", onTouchMove, { passive: false });
    el.addEventListener("touchend", onTouchEnd);
    return () => {
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("touchstart", onTouchStart);
      el.removeEventListener("touchmove", onTouchMove);
      el.removeEventListener("touchend", onTouchEnd);
    };
  }, []); // zoomTo only reads refs

  // pan: drag the grey background, or anywhere with Space held / middle button (mouse & pen; touch scrolls natively)
  const space = useRef(false);
  useEffect(() => {
    const down = (e: KeyboardEvent) => { if (e.code === "Space" && !(e.target as HTMLElement).closest("input,textarea,select,[contenteditable]")) space.current = true; };
    const up = (e: KeyboardEvent) => { if (e.code === "Space") space.current = false; };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => { window.removeEventListener("keydown", down); window.removeEventListener("keyup", up); };
  }, []);
  const drag = useRef<{ x: number; y: number; l: number; t: number; moved: boolean } | null>(null);
  const [panning, setPanning] = useState(false);

  return (
    <div className={cn("relative min-w-0", fill && "h-full", className)}>
      <div ref={box} tabIndex={-1}
        className={cn("overflow-auto outline-none", fill ? "h-full" : "overflow-y-hidden", panning ? "cursor-grabbing select-none" : "")}
        onPointerDown={(e) => {
          const bg = e.target === e.currentTarget || (e.target as HTMLElement).dataset.a4bg !== undefined;
          if (e.pointerType === "touch" || !(e.button === 1 || (e.button === 0 && (space.current || bg)))) return;
          e.preventDefault();
          drag.current = { x: e.clientX, y: e.clientY, l: e.currentTarget.scrollLeft, t: e.currentTarget.scrollTop, moved: false };
          e.currentTarget.setPointerCapture(e.pointerId);
          setPanning(true);
        }}
        onPointerMove={(e) => {
          const g = drag.current;
          if (!g) return;
          if (Math.abs(e.clientX - g.x) + Math.abs(e.clientY - g.y) > 3) g.moved = true;
          e.currentTarget.scrollLeft = g.l - (e.clientX - g.x);
          e.currentTarget.scrollTop = g.t - (e.clientY - g.y);
        }}
        onPointerUp={() => { setPanning(false); setTimeout(() => { drag.current = null; }); }}
        onClickCapture={(e) => { if (drag.current?.moved) { e.stopPropagation(); e.preventDefault(); } }}>
        <div data-a4bg className="w-fit min-w-full p-4">
          <div className="mx-auto" style={{ width: A4_W, zoom: scale }}>{children}</div>
        </div>
      </div>
      <div className="absolute right-3 bottom-3 z-10 flex items-center gap-0.5 rounded-lg border border-line bg-surface/95 p-0.5 shadow-pop backdrop-blur" role="toolbar" aria-label="Zoom">
        <Button size="icon-sm" variant="ghost" aria-label="Zoom out" disabled={scale <= MIN} onClick={() => zoomTo(scale / 1.2)}><Minus /></Button>
        <button type="button" onClick={() => setZoom(zoom === null ? 1 : null)} title={zoom === null ? "Actual size" : "Fit to width"}
          className="w-12 rounded-md py-1 text-center text-[11.5px] font-medium text-fg-2 tabular-nums hover:bg-subtle">{Math.round(scale * 100)}%</button>
        <Button size="icon-sm" variant="ghost" aria-label="Zoom in" disabled={scale >= MAX} onClick={() => zoomTo(scale * 1.2)}><Plus /></Button>
        <Button size="icon-sm" variant="ghost" aria-label="Fit to width" disabled={zoom === null} onClick={() => setZoom(null)}><Maximize /></Button>
      </div>
    </div>
  );
}
