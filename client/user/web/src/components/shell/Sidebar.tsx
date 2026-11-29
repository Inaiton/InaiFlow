"use client";

import { ChevronRight, FileText, PanelLeftClose, PanelLeftOpen, Plus, Search } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useOrg } from "@/core/org/OrgProvider";
import { hasLevel, resolveLevel } from "@/core/permissions/levels";
import { Kbd } from "@/components/ui/kbd";
import { cn } from "@/lib/utils";
import { HelpButton } from "./HelpButton";
import { Logo } from "./Logo";
import { activeNav, NAV, type NavModule } from "./nav-config";
import { useShellUI } from "./shell-ui";
import { SidebarFooter } from "./SidebarFooter";

function useVisibleNav(): NavModule[] {
  const { context } = useOrg();
  return NAV.filter((m) => !m.moduleFlag || context.enabled_modules[m.moduleFlag] !== false)
    .map((m) => ({ ...m, items: m.items.filter((it) => it.perms.some((p) => hasLevel(resolveLevel(context, p), "READ"))) }))
    .filter((m) => m.items.length > 0);
}

/**
 * One DOM for both states so collapse/expand is pure CSS: every row keeps a fixed-width icon cell (icons never move),
 * the sidebar width animates, labels fade and are clipped by the nav's overflow.
 */
const row = "flex w-full items-center overflow-hidden rounded-[10px] no-underline outline-none transition-colors focus-visible:ring-2 focus-visible:ring-primary/40";
const labelCls = (collapsed: boolean) => cn("min-w-0 flex-1 truncate text-left transition-opacity duration-200", collapsed ? "opacity-0" : "opacity-100 delay-100");
/** Collapsible block: grid-rows 0fr↔1fr animates height without measuring. */
const fold = (open: boolean) => cn("grid transition-[grid-template-rows,opacity] duration-300 ease-out", open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0");

export function TenantSidebar({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  const { slug } = useOrg();
  const pathname = usePathname();
  const router = useRouter();
  const base = `/o/${slug}`;
  const sub = pathname.startsWith(base) ? pathname.slice(base.length) : "";
  // Optimistic highlight: the clicked item is active immediately; it expires as soon as the pathname changes.
  const [pending, setPending] = useState<{ sub: string; from: string } | null>(null);
  const goto = (to: string) => setPending({ sub: to, from: pathname });
  const active = activeNav(pending && pending.from === pathname ? pending.sub : sub);
  const modules = useVisibleNav();
  // Warm every visible route (JS + RSC payload) when the browser is idle so a click only waits for data. No-op in dev.
  useEffect(() => {
    const hrefs = modules.flatMap((m) => m.items.map((it) => base + it.href));
    const run = () => hrefs.forEach((h) => router.prefetch(h));
    const id = typeof requestIdleCallback === "function" ? requestIdleCallback(run, { timeout: 3000 }) : window.setTimeout(run, 1500);
    return () => (typeof cancelIdleCallback === "function" ? cancelIdleCallback(id) : clearTimeout(id));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- modules is a fresh array each render; base+count identify it
  }, [base, modules.length, router]);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const expanded = openKey ?? active.module;
  const { open } = useShellUI();
  const canVoucher = hasLevel(resolveLevel(useOrg().context, "accounts.vouchers"), "WRITE");

  return (
    <div className={cn("flex h-full flex-col gap-3 py-4 transition-[padding] duration-300", collapsed ? "px-2" : "px-3")}>
      {/* Header: logo and toggle are absolutely placed so they glide between row (expanded) and column (collapsed). */}
      <div className={cn("relative flex-none transition-[height] duration-300 ease-out", collapsed ? "h-[104px]" : "h-14")}>
        <Logo
          href={base}
          compact={collapsed}
          className={cn("absolute top-0 w-max transition-[left,transform] duration-300 ease-out", collapsed ? "left-1/2 -translate-x-1/2" : "left-0 translate-x-0")}
        />
        <button
          type="button"
          onClick={onToggle}
          className={cn(
            "absolute hidden size-8 place-items-center rounded-lg text-fg-muted transition-[top,right,transform,background-color] duration-300 ease-out hover:bg-subtle lg:grid",
            collapsed ? "top-[64px] right-1/2 translate-x-1/2" : "top-3 right-0 translate-x-0",
          )}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {collapsed ? <PanelLeftOpen className="size-[18px]" /> : <PanelLeftClose className="size-[18px]" />}
        </button>
      </div>

      <nav aria-label="Main" className="flex flex-1 flex-col gap-0.5 overflow-y-auto overflow-x-hidden whitespace-nowrap [scrollbar-width:none] [&::-webkit-scrollbar]:hidden rounded-[20px] border border-line bg-surface px-1.5 pt-3 pb-3 shadow-card">
        <div className={fold(!collapsed)} inert={collapsed}>
          <div className="min-h-0 overflow-hidden px-3.5 pt-1 pb-1.5 text-[10.5px] font-semibold tracking-[0.8px] text-fg-muted">MODULES</div>
        </div>

        {modules.map((m) => {
          const isOpen = expanded === m.key;
          const Icon = m.icon;
          const isActive = active.module === m.key;
          return (
            <div key={m.key}>
              <button
                type="button"
                aria-expanded={isOpen}
                aria-label={m.label}
                title={collapsed ? m.label : undefined}
                onClick={() => {
                  // Open the module and land on its main page; clicking the module you are already on just folds its list.
                  if (!collapsed && isOpen && isActive) return setOpenKey("");
                  const landing = (m.items.find((it) => it.href === m.href) ?? m.items[0])?.href ?? m.href;
                  setOpenKey(m.key);
                  goto(landing);
                  router.push(base + landing);
                }}
                className={cn(row, "h-11 font-semibold text-fg hover:bg-subtle", (isOpen || (collapsed && isActive)) && "bg-subtle")}
              >
                <span className="grid w-[50px] flex-none place-items-center">
                  <Icon className="size-6" style={{ color: m.color }} strokeWidth={1.75} aria-hidden />
                </span>
                <span className={labelCls(collapsed)}>{m.label}</span>
                <ChevronRight className={cn("mr-2.5 size-3.5 flex-none text-fg-muted transition-[transform,opacity] duration-200", isOpen && "rotate-90", collapsed && "opacity-0")} />
              </button>

              <div className={fold(isOpen)} inert={!isOpen}>
                <div className="min-h-0 overflow-hidden">
                  <div className={cn("mt-0.5 mb-1 rounded-xl p-0.5 transition-[margin,background-color,box-shadow] duration-300", collapsed ? "ml-0 bg-subtle shadow-inner" : "ml-[25px] bg-transparent shadow-none")}>
                    <div className={cn("flex flex-col gap-px border-l-[1.5px] transition-[padding,border-color] duration-300", collapsed ? "border-transparent pl-0" : "border-line pl-1.5")}>
                      {m.items.map((it) => {
                        const on = isActive && active.item === it.key;
                        const ItIcon = it.icon;
                        return (
                          <Link
                            key={it.key}
                            href={base + it.href}
                            onClick={() => goto(it.href)}
                            title={collapsed ? it.label : undefined}
                            aria-current={on ? "page" : undefined}
                            className={cn(row, "h-10", on ? "bg-primary-tint font-semibold text-primary-text" : "font-medium text-fg-3 hover:bg-canvas")}
                          >
                            <span className={cn("grid flex-none place-items-center transition-[width] duration-300", collapsed ? "w-[46px]" : "w-9")}>
                              <ItIcon className={cn("size-5", on ? "text-primary" : "text-fg-muted")} strokeWidth={1.75} aria-hidden />
                            </span>
                            <span className={labelCls(collapsed)}>{it.label}</span>
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          );
        })}

        <div className={fold(!collapsed)} inert={collapsed}>
          <div className="flex min-h-0 flex-col gap-0.5 overflow-hidden">
            <div className="mt-1.5 mb-0.5 h-px bg-line" />
            <div className="px-3.5 pt-2 pb-1.5 text-[10.5px] font-semibold tracking-[0.8px] text-fg-muted">QUICK ACTIONS</div>
            <button type="button" onClick={() => open("palette")} className={cn(row, "h-9 font-medium text-fg-3 hover:bg-canvas")}>
              <span className="grid w-[50px] flex-none place-items-center"><Search className="size-4 text-fg-muted" aria-hidden /></span>
              <span className="flex-1 text-left">Commands</span><Kbd className="mr-2">Alt G</Kbd>
            </button>
            <button type="button" onClick={() => open("create")} className={cn(row, "h-9 font-medium text-fg-3 hover:bg-canvas")}>
              <span className="grid w-[50px] flex-none place-items-center"><Plus className="size-4 text-fg-muted" aria-hidden /></span>
              <span className="flex-1 text-left">Create</span><Kbd className="mr-2">Alt C</Kbd>
            </button>
            {canVoucher ? (
              <Link href={`${base}/accounts/vouchers/new?type=SALES`} className={cn(row, "h-9 font-medium text-fg-3 hover:bg-canvas")}>
                <span className="grid w-[50px] flex-none place-items-center"><FileText className="size-4 text-fg-muted" aria-hidden /></span>
                <span className="flex-1">New voucher</span><Kbd className="mr-2">F8</Kbd>
              </Link>
            ) : null}
          </div>
        </div>

        <div className={cn("mt-auto border-t pt-2 transition-colors duration-300", collapsed ? "border-transparent" : "border-line")}>
          <HelpButton collapsed={collapsed} />
        </div>
      </nav>
      <SidebarFooter collapsed={collapsed} />
    </div>
  );
}
