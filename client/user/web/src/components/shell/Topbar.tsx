"use client";

import { Menu, Plus, Search } from "lucide-react";
import { useOptionalOrg } from "@/core/org/OrgProvider";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { useShellUI } from "./shell-ui";

/** Portal target for the current page's breadcrumb (rendered by <PageHeader crumbs>). */
export const ROUTE_SLOT_ID = "topbar-route";

/**
 * Top bar: route takes 50% on desktop; the other half is search + create.
 * Search shrinks first when space is tight; create never shrinks. Below lg both collapse to icon squares.
 */
export function Topbar() {
  const org = useOptionalOrg();
  const { open } = useShellUI();
  return (
    <header className="flex items-center gap-2 border-b border-line pb-2.5 lg:gap-1.5">
      <Button variant="secondary" size="icon" className="size-9 flex-none rounded-lg lg:hidden" aria-label="Open navigation" onClick={() => open("mobileNav")}>
        <Menu />
      </Button>
      <div id={ROUTE_SLOT_ID} className="min-w-0 flex-1 overflow-hidden lg:flex-none lg:basis-[calc(50%-0.375rem)]" />
      <div className="flex flex-none items-center gap-2 lg:min-w-0 lg:flex-1 lg:gap-1.5">
        <button
          type="button"
          onClick={() => open("palette")}
          aria-label="Search or run a command (Alt G)"
          className="flex size-9 flex-none items-center justify-center gap-2.5 rounded-lg border border-line bg-subtle text-left lg:h-9 lg:min-w-0 lg:flex-1 lg:justify-start lg:pr-2 lg:pl-3.5"
        >
          <Search className="size-4 flex-none text-fg-muted" aria-hidden />
          <span className="hidden min-w-0 flex-1 truncate text-[13px] text-fg-muted lg:block">Search or run a command…</span>
          <Kbd className="hidden bg-surface lg:inline-flex">Alt G</Kbd>
        </button>
        {org ? (
          <Button variant="primary" aria-label="Create (Alt C)" className="size-9 flex-none rounded-lg px-0 lg:w-auto lg:px-4" onClick={() => open("create")}>
            <Plus /> <span className="hidden lg:inline">Create</span> <span className="hidden text-[11px] font-medium opacity-75 xl:inline">Alt C</span>
          </Button>
        ) : null}
      </div>
    </header>
  );
}
