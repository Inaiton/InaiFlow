"use client";

import { FilePlus2, FileText, Image as ImageIcon, Paperclip } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button, EmptyState, Skeleton } from "@/components/ui";
import type { Schemas } from "@/core/api/types";
import { formatDate } from "@/core/dates";
import { useCan } from "@/core/permissions/Can";
import { AddDocumentDialog, useDocsPath, useDocuments } from "@/features/documents/public";
import { OpsPanel } from "../shared/OpsLayout";

const ROW = 52; // px per row; the list shows five, then scrolls

/** Files and reports for the whole run (newest first); new ones attach to the picked step. */
export function RunReports({ run, step, number }: { run: Schemas["RunOut"]; step: Schemas["StepOut"] | undefined; number: string }) {
  const d = useDocsPath();
  const canRead = useCan("documents.explorer", "READ");
  const canUpload = useCan("documents.capture_upload", "WRITE");
  const canWrite = useCan("documents.editor", "WRITE");
  const canAdd = canUpload || canWrite;
  const docs = useDocuments({ linked_period_run_id: run.id, limit: 100, offset: 0 }, canRead);
  const [open, setOpen] = useState(false);
  const stepNo = new Map(run.steps.map((s) => [s.id, s]));
  const items = [...(docs.data?.items ?? [])].sort((a, b) => b.created_at.localeCompare(a.created_at));
  const ctx = `run=${run.id}${step ? `&step=${step.id}` : ""}`;

  return (
    <OpsPanel icon={FileText} tone="sky" title="Attachments & reports"
      description={docs.data ? `${docs.data.total} on this run${step ? ` · new ones go to step ${number}` : ""}` : undefined}
      actions={canAdd ? <Button variant="primary" onClick={() => setOpen(true)}><FilePlus2 /> Add report</Button> : undefined}>
      <div className="overflow-y-auto rounded-xl border border-line" style={{ height: ROW * 5 + 2 }}>
        {!canRead ? <p className="m-0 p-4 text-[13px] text-fg-muted">You don’t have access to documents.</p> : !docs.data ? <Skeleton className="h-full w-full rounded-none" /> : items.length === 0 ? (
          <EmptyState icon={Paperclip} tone="indigo" title="Nothing attached yet" description="Add photos, bills, gauge printouts or a step report." className="py-6" />
        ) : (
          <ul className="m-0 list-none p-0">
            {items.map((doc) => {
              const at = doc.linked_step_id ? stepNo.get(doc.linked_step_id) : undefined;
              const Icon = doc.file_mime_type?.startsWith("image/") ? ImageIcon : doc.file_mime_type ? Paperclip : FileText;
              return (
                <li key={doc.id} className="border-b border-line last:border-b-0">
                  <Link href={doc.file_mime_type ? d(`?doc=${doc.id}&folder=${doc.folder_id}`) : d(`/editor/${doc.id}`)}
                    className="flex items-center gap-3 px-3 no-underline hover:bg-subtle" style={{ height: ROW - 1 }}>
                    <span className="grid size-8 flex-none place-items-center rounded-lg bg-canvas"><Icon className={doc.file_mime_type ? "size-4 text-fg-muted" : "size-4 text-sky-text"} aria-hidden /></span>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-[13px] font-medium text-fg">{doc.title}</span>
                      <span className="truncate text-[11.5px] text-fg-muted">{at ? `${at.step_name} · ` : "Whole run · "}{doc.prepared_by_name} · {formatDate(doc.created_at)}</span>
                    </span>
                    <span className="text-[11px] text-fg-muted">{doc.approval_status === "DRAFT" ? "Draft" : doc.approval_status.replace("_", " ").toLowerCase()}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <AddDocumentDialog open={open} onOpenChange={setOpen} folderId={run.doc_folder_id}
        links={{ linked_period_run_id: run.id, linked_step_id: step?.id ?? null }}
        subtitle={`${run.run_title}${step ? ` · step ${number} ${step.step_name}` : ""}`}
        reportHref={(t) => d(`/reports/new?${ctx}${t ? `&template=${t}` : ""}`)} />
    </OpsPanel>
  );
}
