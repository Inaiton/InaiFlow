"use client";

import { Download, Play } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button, ConfirmDialog, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui";
import type { Schemas } from "@/core/api/types";
import { describeError } from "@/core/api/error-messages";
import { useCan } from "@/core/permissions/Can";
import { saveBlob } from "@/features/documents/public";
import { useDossier, useRunAction } from "../../api/runs";

type Run = Schemas["RunOut"];

/** Header actions: dossier export and the one primary action (start or close). Hold / resume / cancel live in the side panel. */
export function RunActions({ run }: { run: Run }) {
  const canRun = useCan("operations.runs_execution", "WRITE");
  const canFull = useCan("operations.runs_execution", "FULL");
  const start = useRunAction(run.id, "start");
  const complete = useRunAction(run.id, "complete");
  const dossier = useDossier(run.id);
  const [dlg, setDlg] = useState<"complete" | null>(null);
  const allDone = run.steps.every((s) => s.status === "PASSED" || s.status === "SKIPPED" || s.status === "LOCKED" || s.status === "PENDING")
    && run.steps.some((s) => s.node_shape === "TERMINATOR" && s.executed_at);

  const download = async (format: "pdf" | "docx") => {
    try {
      const blob = await dossier.mutateAsync(format);
      saveBlob(blob, `${run.run_title} — dossier.${format}`);
    } catch (e) {
      toast.error(describeError(e));
    }
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild><Button className="w-full" loading={dossier.isPending}><Download /> Download</Button></DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem onSelect={() => void download("pdf")}>Download PDF</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => void download("docx")}>Download Word (.docx)</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {run.status === "PLANNED" && canRun ? <Button className="w-full" variant="primary" loading={start.isPending} onClick={() => start.mutate()}><Play /> Start run</Button> : null}
      {run.status === "IN_PROGRESS" && canFull ? (
        <Button className="w-full" variant={allDone ? "primary" : "secondary"} onClick={() => setDlg("complete")}>Close run</Button>
      ) : null}
      <ConfirmDialog open={dlg === "complete"} onOpenChange={(o) => !o && setDlg(null)} title="Close the run and post costing?"
        description="Posts the Manufacturing Journal (raw material consumed, finished goods at unit cost, scrap) and freezes the unit cost. Every reachable step must be done."
        confirmLabel="Close run" loading={complete.isPending} onConfirm={async () => { await complete.mutateAsync(); setDlg(null); }} />
    </>
  );
}
