"use client";

import { Camera, FilePlus2, FileText, FileUp, LayoutTemplate, Paperclip } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, type DragEvent } from "react";
import { toast } from "sonner";
import { Button, Dialog, DialogContent, IconTile, Skeleton } from "@/components/ui";
import { describeError } from "@/core/api/error-messages";
import { useCan } from "@/core/permissions/Can";
import { validateFile } from "@/core/upload";
import { cn } from "@/lib/utils";
import { useUploadDocument } from "../../api/documents";
import { REPORT_DOC, useTemplates } from "../../api/templates";
import { ALLOWED_MIME, titleFromFile } from "../../lib/transfer";

export interface DocumentLinks {
  linked_period_run_id?: string | null;
  linked_step_id?: string | null;
  linked_stock_item_id?: string | null;
  linked_voucher_id?: string | null;
}

/**
 * Universal "add a document" popup: attach files (drag & drop) or take a picture on the left, create a report
 * on the right (pick a template or start blank). Used wherever a record collects files and reports.
 */
export function AddDocumentDialog({ open, onOpenChange, folderId, links, reportHref, title = "Add report", subtitle }: {
  open: boolean; onOpenChange: (o: boolean) => void; folderId: string | null; links: DocumentLinks;
  /** Where "create report" goes; null = blank document. */
  reportHref: (templateId: string | null) => string; title?: string; subtitle?: string;
}) {
  const router = useRouter();
  const canUpload = useCan("documents.capture_upload", "WRITE");
  const canEdit = useCan("documents.editor", "WRITE");
  const templates = useTemplates(REPORT_DOC);
  const upload = useUploadDocument();
  const fileRef = useRef<HTMLInputElement>(null);
  const camRef = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [choosing, setChoosing] = useState(false);

  const onFiles = async (files: FileList | File[] | null) => {
    if (!files || !folderId) return;
    let ok = 0;
    for (const file of Array.from(files)) {
      const err = validateFile(file, { types: ALLOWED_MIME });
      if (err) { toast.error(`${file.name}: ${err}`); continue; }
      try {
        setProgress(0);
        await upload.mutateAsync({ file, onProgress: setProgress, meta: { folder_id: folderId, title: titleFromFile(file.name), source_type: file.type.startsWith("image/") ? "CAMERA_SCAN" : "FILE_UPLOAD", ...links } });
        ok += 1;
      } catch (e) {
        toast.error(`${file.name}: ${describeError(e)}`);
      }
    }
    setProgress(null);
    if (ok) {
      toast.success(`${ok} file${ok === 1 ? "" : "s"} attached`);
      onOpenChange(false);
    }
  };
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDrag(false);
    if (canUpload) void onFiles(e.dataTransfer.files);
  };
  const go = (templateId: string | null) => { onOpenChange(false); router.push(reportHref(templateId)); };

  return (
    <Dialog open={open} onOpenChange={(o) => { setChoosing(false); onOpenChange(o); }}>
      <DialogContent size="lg"
        title={<span className="flex items-center gap-3 text-[19px] font-semibold tracking-[-0.2px]"><IconTile icon={FilePlus2} tone="indigo" size={42} />{title}</span>}
        description={subtitle}>
        <div className="grid gap-4 md:grid-cols-2">
          <section aria-label="Attach" className="flex flex-col gap-3">
            <h3 className="m-0 flex items-center gap-2 text-[15px] font-semibold text-fg"><Paperclip className="size-4" aria-hidden /> Attach</h3>
            <input ref={fileRef} type="file" multiple className="sr-only" aria-label="Choose files" accept={ALLOWED_MIME.join(",")} onChange={(e) => { void onFiles(e.target.files); e.target.value = ""; }} />
            <input ref={camRef} type="file" accept="image/*" capture="environment" className="sr-only" aria-label="Take a picture" onChange={(e) => { void onFiles(e.target.files); e.target.value = ""; }} />
            <button type="button" disabled={!canUpload || !folderId || progress !== null}
              onClick={() => fileRef.current?.click()}
              onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={onDrop}
              className={cn("flex min-h-52 flex-1 flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed px-4 py-8 text-center text-[13px] text-fg-muted transition-colors disabled:opacity-60",
                drag ? "border-primary bg-primary-tint" : "border-line-strong bg-canvas hover:bg-subtle")}>
              <span className="grid size-11 place-items-center rounded-full bg-surface text-fg shadow-xs"><FileUp className="size-5" aria-hidden /></span>
              <span className="font-semibold text-fg">{progress !== null ? `Uploading… ${progress}%` : "Drop files here or click to browse"}</span>
              <span>PDF, images, Word or Excel</span>
            </button>
            <Button size="lg" disabled={!canUpload || !folderId || progress !== null} onClick={() => camRef.current?.click()}><Camera /> Take picture</Button>
            {!folderId ? <p className="m-0 text-xs text-fg-muted">This record has no document folder yet.</p> : !canUpload ? <p className="m-0 text-xs text-fg-muted">You can’t upload documents.</p> : null}
          </section>
          <section aria-label="Create report" className="flex flex-col gap-3">
            <h3 className="m-0 flex items-center gap-2 text-[15px] font-semibold text-fg"><FileText className="size-4" aria-hidden /> Create report</h3>
            {!choosing ? (
              <button type="button" disabled={!canEdit} onClick={() => setChoosing(true)}
                className="flex min-h-52 flex-1 flex-col items-center justify-center gap-2 rounded-2xl border-2 border-line bg-surface px-4 py-8 text-center text-[13px] text-fg-muted hover:border-line-strong disabled:opacity-60">
                <span className="grid size-11 place-items-center rounded-full bg-primary-tint text-primary"><LayoutTemplate className="size-5" aria-hidden /></span>
                <span className="font-semibold text-fg">Create report</span>
                <span>From a template or a blank document</span>
              </button>
            ) : (
              <div className="flex max-h-72 flex-col gap-2 overflow-y-auto pr-1">
                <button type="button" onClick={() => go(null)} className="flex items-center gap-3 rounded-xl border-2 border-dashed border-line-strong px-3 py-2.5 text-left hover:bg-subtle">
                  <FilePlus2 className="size-4 text-fg" aria-hidden />
                  <span className="flex flex-col"><span className="text-[13px] font-semibold text-fg">Blank document</span><span className="text-[11.5px] text-fg-muted">Company header, then write freely</span></span>
                </button>
                {!templates.data ? <Skeleton className="h-24" /> : templates.data.map((t) => (
                  <button key={t.id} type="button" onClick={() => go(t.id)} className="flex items-center gap-3 rounded-xl border border-line px-3 py-2.5 text-left hover:border-line-strong">
                    <LayoutTemplate className="size-4 text-sky-text" aria-hidden />
                    <span className="flex min-w-0 flex-col"><span className="truncate text-[13px] font-semibold text-fg">{t.name}</span><span className="truncate text-[11.5px] text-fg-muted">{t.description ?? (t.is_system_default ? "Default template" : "Template")}</span></span>
                  </button>
                ))}
              </div>
            )}
            {!canEdit ? <p className="m-0 text-xs text-fg-muted">You can’t create documents.</p> : null}
          </section>
        </div>
      </DialogContent>
    </Dialog>
  );
}
