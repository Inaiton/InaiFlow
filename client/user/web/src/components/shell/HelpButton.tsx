"use client";

import { CircleHelp } from "lucide-react";
import { Kbd } from "@/components/ui/kbd";
import { cn } from "@/lib/utils";
import { useShellUI } from "./shell-ui";

/** Same icon-cell layout as the nav rows so it stays put while the sidebar collapses. */
export function HelpButton({ collapsed = false }: { collapsed?: boolean }) {
  const { open } = useShellUI();
  return (
    <button
      type="button"
      onClick={() => open("help")}
      aria-label="Help and shortcuts (?)"
      title={collapsed ? "Help and shortcuts (?)" : undefined}
      className="flex h-11 w-full items-center overflow-hidden rounded-[10px] text-[13px] font-medium text-fg-3 outline-none transition-colors hover:bg-canvas focus-visible:ring-2 focus-visible:ring-primary/40"
    >
      <span className="grid w-[50px] flex-none place-items-center">
        <CircleHelp className="size-6 text-fg-muted" aria-hidden />
      </span>
      <span className={cn("flex min-w-0 flex-1 items-center transition-opacity duration-200", collapsed ? "opacity-0" : "opacity-100 delay-100")}>
        <span className="flex-1 text-left">Help</span>
        <Kbd className="mr-2">?</Kbd>
      </span>
    </button>
  );
}
