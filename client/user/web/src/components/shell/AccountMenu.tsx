"use client";

import { useQuery } from "@tanstack/react-query";
import { Building2, Check, ChevronUp, KeyRound, LogOut, Plus, User } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/core/auth/AuthProvider";
import { myOrgsQuery, useOptionalOrg } from "@/core/org/OrgProvider";
import { cn } from "@/lib/utils";
import { Avatar } from "@/components/ui/icon-tile";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

/** Preserve the module section (accounts/operations/documents/organization) when switching orgs. */
export function switchTarget(pathname: string, fromSlug: string, toSlug: string): string {
  const prefix = `/o/${fromSlug}`;
  const rest = pathname.startsWith(prefix) ? pathname.slice(prefix.length) : "";
  const section = rest.split("/")[1];
  const keep = section && ["accounts", "operations", "documents", "organization"].includes(section) ? `/${section}` : "";
  return `/o/${toSlug}${keep === "/organization" ? "/organization/profile" : keep}`;
}

/** Sidebar-bottom account chip: shows the current organization; opens upward with all orgs + profile actions. */
export function AccountMenu({ collapsed = false }: { collapsed?: boolean }) {
  const org = useOptionalOrg();
  const { user, logout, isImpersonating } = useAuth();
  const orgs = useQuery({ ...myOrgsQuery(), enabled: !isImpersonating });
  const router = useRouter();
  const pathname = usePathname();
  const name = user?.full_name ?? org?.context.impersonation?.admin_name ?? (isImpersonating ? "Support session" : "Account");
  const title = org ? org.context.mailing_name || org.context.legal_name : "Personal space";
  const sub = org ? org.context.role_name : user?.email ?? "Not in an organization";

  const chip = (
    <span className="flex w-full items-center overflow-hidden rounded-xl py-1 text-left transition-colors hover:bg-subtle">
      <span className="grid w-16 flex-none place-items-center">
        <Avatar name={org ? title : name} src={org ? org.context.logo_url : user?.avatar_url} size={40} />
      </span>
      <span className={cn("flex min-w-0 flex-1 items-center gap-2 pr-2.5 transition-opacity duration-200", collapsed ? "opacity-0" : "opacity-100 delay-100")}>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-[13px] font-semibold text-fg">{title}</span>
          <span className="truncate text-[11.5px] text-fg-muted">{sub}</span>
        </span>
        {isImpersonating ? null : <ChevronUp className="size-4 flex-none text-fg-muted" aria-hidden />}
      </span>
    </span>
  );
  if (isImpersonating) return chip;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="w-full rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-primary/40" aria-label="Organizations and account">
        {chip}
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" className="w-72">
        <DropdownMenuLabel>Your organizations</DropdownMenuLabel>
        {(orgs.data ?? []).map((o) => (
          <DropdownMenuItem
            key={o.org_id}
            disabled={o.membership_status !== "ACTIVE"}
            onSelect={() => router.push(org ? switchTarget(pathname, org.slug, o.workspace_slug) : `/o/${o.workspace_slug}`)}
          >
            <Avatar name={o.mailing_name || o.legal_name} src={o.logo_url} size={28} />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate font-medium">{o.mailing_name || o.legal_name}</span>
              <span className="text-[11.5px] text-fg-muted">{o.role_name} · {o.public_join_code}</span>
            </span>
            {org && o.workspace_slug === org.slug ? <Check className="!text-primary" /> : null}
          </DropdownMenuItem>
        ))}
        <DropdownMenuItem onSelect={() => router.push("/organizations/new")}><Plus /> Create organization</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuLabel className="normal-case tracking-normal">
          <span className="block text-[13px] font-semibold text-fg">{name}</span>
          {user ? <span className="block truncate text-xs font-normal text-fg-muted">{user.email}</span> : null}
        </DropdownMenuLabel>
        <DropdownMenuItem onSelect={() => router.push("/me")}><User /> Personal space</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => router.push("/me/organizations")}><Building2 /> My organizations</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => router.push("/me/security")}><KeyRound /> Profile &amp; security</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem destructive onSelect={() => void logout()}><LogOut /> Sign out</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
