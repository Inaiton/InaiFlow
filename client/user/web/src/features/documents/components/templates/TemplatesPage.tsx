"use client";

import { Copy, FolderInput, FolderPlus, FolderTree as FolderTreeIcon, MoreHorizontal, Pencil, Plus, Search, Settings2, Trash2, Folder, FilePlus2 } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import {
  Badge, Button, ConfirmDialog, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, EmptyState, ErrorState, Input, PageHeader, Sheet, SheetContent, Skeleton,
} from "@/components/ui";
import { describeError } from "@/core/api/error-messages";
import { formatDate } from "@/core/dates";
import { useCan } from "@/core/permissions/Can";
import { useFolder, useFolderPath, useFolders, type FolderOut } from "../../api/folders";
import { REPORT_DOC, useCloneTemplate, useCreateTemplate, useDeleteTemplate, useMoveTemplate, useTemplates, useTemplatesRoot, type TemplateOut } from "../../api/templates";
import { useDocsPath } from "../../paths";
import { FolderDialogs, type FolderDialog } from "../explorer/FolderDialogs";
import { FolderPickerDialog } from "../explorer/FolderPickerDialog";
import { FolderTree } from "../explorer/FolderTree";
import { SplitPane } from "../shared/SplitPane";
import { FolderRulesTab } from "./FolderRulesTab";
import { TemplateThumb } from "./TemplateThumb";

/** /documents/templates — report templates filed in folders under the locked "Templates" root. */
export function TemplatesPage() {
  const d = useDocsPath();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const root = useTemplatesRoot();
  const folderId = params.get("folder") ?? root.data?.id ?? null;
  const isRoot = folderId === root.data?.id;
  const folder = useFolder(isRoot ? null : folderId);
  const path = useFolderPath(isRoot ? null : folderId);
  const current = isRoot ? root.data : folder.data;
  const kids = useFolders(folderId, Boolean(folderId));
  const list = useTemplates(REPORT_DOC);
  const create = useCreateTemplate();
  const clone = useCloneTemplate();
  const del = useDeleteTemplate();
  const move = useMoveTemplate();
  const canWrite = useCan("documents.templates", "WRITE");
  const canFull = useCan("documents.templates", "FULL");
  const [q, setQ] = useState("");
  const [treeOpen, setTreeOpen] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [dialog, setDialog] = useState<FolderDialog>(null);
  const [deleting, setDeleting] = useState<TemplateOut | null>(null);
  const [moving, setMoving] = useState<TemplateOut | null>(null);

  const open = (f: FolderOut | null) => {
    setTreeOpen(false);
    setQ("");
    const sp = new URLSearchParams(params.toString());
    if (f && f.id !== root.data?.id) sp.set("folder", f.id);
    else sp.delete("folder");
    router.replace(`${pathname}?${sp.toString()}`, { scroll: false });
  };
  const newTemplate = async () => {
    const t = await create.mutateAsync({ template_type: REPORT_DOC, name: "Untitled template", folder_id: folderId, content_schema: { blocks: [] } });
    router.push(d(`/templates/${t.id}`));
  };
  const copy = async (t: TemplateOut) => router.push(d(`/templates/${(await clone.mutateAsync(t.id)).id}`));

  const searching = q.trim().length > 0;
  const shown = (list.data ?? []).filter((t) => (searching
    ? `${t.name} ${t.description ?? ""}`.toLowerCase().includes(q.trim().toLowerCase())
    : (t.folder_id ?? root.data?.id) === folderId));
  const crumbs = [{ label: "Documents", href: d() }, { label: "Templates", href: d("/templates") }, ...(path.data ?? []).slice(1).map((p) => ({ label: p.name, href: d(`/templates?folder=${p.id}`) }))];
  const error = root.error ?? list.error;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader crumbs={crumbs} title={isRoot || !current ? "Templates" : current.name}
        description="A4 report layouts. Every report gets the border, company strip and date automatically — design everything else."
        actions={<>
          <Button onClick={() => setRulesOpen(true)}><Settings2 /> <span className="max-sm:sr-only">Monthly folders</span></Button>
          {canWrite ? <Button variant="primary" loading={create.isPending} disabled={!folderId} onClick={() => void newTemplate()}><Plus /> New template</Button> : null}
        </>} />
      {error ? <ErrorState message={describeError(error)} onRetry={() => { void root.refetch(); void list.refetch(); }} /> : (
        <SplitPane leftTitle="Template folders" mobileOpen={treeOpen} onMobileOpenChange={setTreeOpen}
          left={root.data ? <FolderTree root={root.data} selectedId={folderId} onSelect={open} expandPath={(path.data ?? []).map((p) => p.id)} /> : <Skeleton className="h-32" />}
          right={<>
            <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2.5">
              <Button className="lg:hidden" size="sm" onClick={() => setTreeOpen(true)}><FolderTreeIcon /> Folders</Button>
              <Input className="min-w-0 flex-1 sm:max-w-xs" prefix={<Search className="size-4" />} placeholder="Search all templates" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search templates" />
              <span className="hidden flex-1 sm:block" />
              {canWrite && current ? <Button size="sm" onClick={() => setDialog("new")}><FolderPlus /> <span className="max-sm:sr-only">New folder</span></Button> : null}
              {canWrite && current && !isRoot ? (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild><Button size="icon-sm" aria-label="Folder actions"><MoreHorizontal /></Button></DropdownMenuTrigger>
                  <DropdownMenuContent>
                    <DropdownMenuItem onSelect={() => setDialog("rename")}>Rename</DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => setDialog("move")}>Move</DropdownMenuItem>
                    {canFull ? <DropdownMenuItem destructive onSelect={() => setDialog("delete")}>Delete</DropdownMenuItem> : null}
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : null}
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-3">
              {!list.data || !root.data ? <Skeleton className="h-60" /> : (
                <div className="flex flex-col gap-4">
                  {!searching && kids.data?.length ? (
                    <ul aria-label="Folders" className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-2 p-0">
                      {kids.data.map((f) => (
                        <li key={f.id}><button type="button" onClick={() => open(f)} className="flex w-full items-center gap-2 rounded-lg border border-line px-3 py-2 text-left text-[13px] font-medium text-fg hover:border-line-strong hover:bg-subtle">
                          <Folder className="size-4 flex-none text-sky-text" aria-hidden /><span className="truncate">{f.name}</span>
                        </button></li>
                      ))}
                    </ul>
                  ) : null}
                  {shown.length === 0 ? (
                    <EmptyState icon={FilePlus2} title={searching ? "No templates match" : "No templates in this folder"}
                      description={searching ? undefined : "Design an A4 report layout once, then reuse it for every run."}
                      action={canWrite && !searching ? <Button variant="primary" loading={create.isPending} onClick={() => void newTemplate()}><Plus /> New template</Button> : undefined} />
                  ) : (
                    <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-3 p-0">
                      {shown.map((t) => (
                        <li key={t.id} className="group flex flex-col overflow-hidden rounded-xl border border-line bg-surface hover:border-line-strong hover:shadow-xs">
                          <Link href={d(`/templates/${t.id}`)} className="flex justify-center bg-canvas px-3 pt-3 no-underline" aria-label={`Open ${t.name}`}>
                            <TemplateThumb schema={t.content_schema} />
                          </Link>
                          <div className="flex flex-1 flex-col gap-1 border-t border-line px-3 py-2.5">
                            <span className="flex items-start gap-1.5">
                              <span className="line-clamp-2 flex-1 text-[13px] font-semibold text-fg">{t.name}</span>
                              <TemplateMenu t={t} canWrite={canWrite} canFull={canFull} onClone={() => void copy(t)} onMove={() => setMoving(t)} onDelete={() => setDeleting(t)} editHref={d(`/templates/${t.id}`)} />
                            </span>
                            <span className="line-clamp-2 text-[11.5px] text-fg-muted">{t.description ?? "—"}</span>
                            <span className="mt-auto flex items-center gap-1.5 pt-1">
                              <Badge tone={t.is_system_default ? "gray" : "violet"}>{t.is_system_default ? "Standard" : "Custom"}</Badge>
                              <span className="text-[11px] text-fg-faint">{formatDate(t.updated_at)}</span>
                            </span>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          </>} />
      )}
      <FolderDialogs dialog={dialog} folder={current ?? null} root={root.data ?? null} onClose={() => setDialog(null)} onDeleted={() => open(null)} />
      <FolderPickerDialog open={Boolean(moving)} onOpenChange={(o) => !o && setMoving(null)} title={`Move “${moving?.name ?? ""}” to…`} confirmLabel="Move here"
        root={root.data ?? null} loading={move.isPending}
        onPick={async (f) => { if (moving) await move.mutateAsync({ id: moving.id, folderId: f.id === root.data?.id ? null : f.id }); setMoving(null); }} />
      <ConfirmDialog open={Boolean(deleting)} onOpenChange={(o) => !o && setDeleting(null)} title={`Delete “${deleting?.name ?? ""}”?`} description="Reports already made from it are not affected." destructive confirmLabel="Delete"
        loading={del.isPending} onConfirm={async () => { if (deleting) await del.mutateAsync(deleting.id); setDeleting(null); }} />
      <Sheet open={rulesOpen} onOpenChange={setRulesOpen}>
        <SheetContent title="Monthly folders" description="Folders created automatically every month in the vault" width={560}><FolderRulesTab /></SheetContent>
      </Sheet>
    </div>
  );
}

function TemplateMenu({ t, canWrite, canFull, onClone, onMove, onDelete, editHref }: {
  t: TemplateOut; canWrite: boolean; canFull: boolean; onClone: () => void; onMove: () => void; onDelete: () => void; editHref: string;
}) {
  if (!canWrite) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild><Button size="icon-sm" variant="ghost" aria-label={`Actions for ${t.name}`}><MoreHorizontal /></Button></DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {!t.is_system_default ? <DropdownMenuItem asChild><Link href={editHref}><Pencil /> Edit</Link></DropdownMenuItem> : null}
        <DropdownMenuItem onSelect={onClone}><Copy /> {t.is_system_default ? "Clone to edit" : "Duplicate"}</DropdownMenuItem>
        <DropdownMenuItem onSelect={onMove}><FolderInput /> Move to folder</DropdownMenuItem>
        {!t.is_system_default && canFull ? <DropdownMenuItem destructive onSelect={onDelete}><Trash2 /> Delete</DropdownMenuItem> : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
