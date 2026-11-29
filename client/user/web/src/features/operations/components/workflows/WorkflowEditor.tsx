"use client";

import { CheckCircle2, History, Pencil, Rocket, ShieldCheck, Trash2 } from "lucide-react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Badge, Button, ConfirmDialog, ErrorState, Hint, PageHeader, Skeleton } from "@/components/ui";
import { describeError } from "@/core/api/error-messages";
import { useCan } from "@/core/permissions/Can";
import { useShortcut, useShortcutScope } from "@/core/shortcuts/registry";
import { useDeleteWorkflow, usePublishWorkflow, useReviseWorkflow, useSaveWorkflow, useValidateWorkflow, useWorkflow, useWorkflowVersions } from "../../api/workflows";
import { issuesByNode, validateGraph, type ValidationIssue } from "../../lib/graph";
import { useOpsPath } from "../../paths";
import { EdgePanel, NodePanel } from "./NodePanel";
import { ShapePalette } from "./ShapePalette";
import { createCanvasStore, useFlowchartCanvasStore } from "./useFlowchartCanvasStore";
import { ValidationList } from "./ValidationList";
import { VersionsSheet } from "./VersionsSheet";

const FlowCanvas = dynamic(() => import("../shared/FlowCanvas"), { ssr: false, loading: () => <Skeleton className="h-full w-full" /> });

type SaveState = "idle" | "saving" | "saved" | "error";

/** /operations/workflows/[id] — flowchart studio (design Ops-Workflow / WF-*). */
export function WorkflowEditor({ workflowId }: { workflowId: string }) {
  const wf = useWorkflow(workflowId);
  if (wf.isError) return <ErrorState message={describeError(wf.error)} onRetry={() => void wf.refetch()} />;
  if (!wf.data) return <Skeleton className="h-[70vh]" />;
  return <Editor key={`${wf.data.id}-${wf.data.status}`} wf={wf.data} />;
}

function Editor({ wf }: { wf: NonNullable<ReturnType<typeof useWorkflow>["data"]> }) {
  const p = useOpsPath();
  const router = useRouter();
  const canWrite = useCan("operations.workflows", "WRITE");
  const canPublish = useCan("operations.workflows", "FULL");
  const published = wf.status !== "DRAFT";
  // Drafts autosave in place; a published version is edited locally and saved as its next revision (v1r1, v1r2…).
  const readOnly = published ? !canPublish : !canWrite;
  const store = useMemo(() => createCanvasStore(wf.graph_definition, readOnly), [wf.graph_definition, readOnly]);
  const graph = useFlowchartCanvasStore(store, (s) => s.graph);
  const selected = useFlowchartCanvasStore(store, (s) => s.selected);
  const revision = useFlowchartCanvasStore(store, (s) => s.revision);
  const save = useSaveWorkflow(wf.id);
  const validate = useValidateWorkflow(wf.id);
  const publish = usePublishWorkflow(wf.id);
  const revise = useReviseWorkflow(wf.id);
  const remove = useDeleteWorkflow();
  const versions = useWorkflowVersions(wf.id, published);
  const nextRev = 1 + Math.max(0, ...(versions.data ?? []).filter((v) => v.version === wf.version).map((v) => v.revision));
  const nextLabel = `v${wf.version}r${nextRev}`;
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [serverIssues, setServerIssues] = useState<{ errors: ValidationIssue[]; warnings: ValidationIssue[] } | null>(null);
  const [confirmPublish, setConfirmPublish] = useState(false);
  const [versionsOpen, setVersionsOpen] = useState(false);
  const savedRev = useRef(0);

  const flush = useCallback(async () => {
    const s = store.get();
    if (s.readOnly || published || s.revision === savedRev.current) return true;
    setSaveState("saving");
    try {
      await save.mutateAsync({ graph_definition: s.graph });
      savedRev.current = s.revision;
      setSaveState("saved");
      return true;
    } catch {
      setSaveState("error");
      return false;
    }
  }, [save, store, published]);

  useEffect(() => {
    if (readOnly || published || revision === savedRev.current) return;
    setServerIssues(null);
    const t = setTimeout(() => void flush(), 1200);
    return () => clearTimeout(t);
  }, [revision, readOnly, published, flush]);

  useShortcutScope("workflow-studio");
  useShortcut("ctrl+s", () => void flush(), { scope: "workflow-studio", description: "Save draft", allowInInputs: true });

  const local = useMemo(() => validateGraph(graph), [graph]);
  const issues = serverIssues ?? local;
  const byNode = useMemo(() => issuesByNode([...issues.errors, ...issues.warnings]), [issues]);
  const decorate = useCallback((id: string) => ({ issues: byNode.get(id) }), [byNode]);
  const selNode = selected?.kind === "node" ? graph.nodes.find((n) => n.id === selected.id) : undefined;
  const selEdge = selected?.kind === "edge" ? graph.edges.find((e) => e.id === selected.id) : undefined;

  const dirty = published && revision > 0; // published versions never autosave, so any canvas change is an unsaved edit
  const runValidate = async () => {
    if (published) {
      const r = validateGraph(store.get().graph);
      setServerIssues(r);
      return { valid: r.errors.length === 0, ...r };
    }
    if (!(await flush())) return null;
    const r = await validate.mutateAsync();
    setServerIssues({ errors: r.errors, warnings: r.warnings });
    return r;
  };
  const doPublish = async () => {
    const r = await runValidate();
    if (r?.valid) await publish.mutateAsync();
    setConfirmPublish(false);
  };
  const saveRevision = async () => {
    const r = await runValidate();
    if (!r?.valid) return;
    const out = await revise.mutateAsync({ graph_definition: store.get().graph });
    router.push(p(`/workflows/${out.id}`));
  };
  const deleteDraft = async () => {
    await remove.mutateAsync(wf.id);
    router.push(wf.stock_item_id ? p(`/items/${wf.stock_item_id}`) : p("/items"));
  };

  const live = wf.status === "PUBLISHED";
  const statusText = published ? (live ? "Live" : "Superseded") : "Draft";
  const status = saveState === "saving" ? "Saving…" : saveState === "saved" ? "All changes saved" : saveState === "error" ? "Couldn’t save — retrying on next change" : "Draft";
  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        crumbs={[{ label: "Operations", href: p() }, { label: "Items & processes", href: p("/items") }, ...(wf.stock_item_id ? [{ label: wf.stock_item_name ?? "Item", href: p(`/items/${wf.stock_item_id}`) }] : []), { label: wf.label }]}
        title={<span className="flex items-center gap-2">{wf.stock_item_name ?? "Workflow"} <Badge tone={live ? "success" : published ? "gray" : "indigo"}>{wf.label} · {statusText}</Badge></span>}
        description={published ? (dirty ? `Unsaved edits — saving creates ${nextLabel} and makes it live` : `${wf.active_run_count} active run(s) use this version`) : status}
        actions={
          <>
            <Button onClick={() => setVersionsOpen(true)}><History /> Versions</Button>
            {!readOnly ? <Button onClick={() => void runValidate()} loading={validate.isPending}><ShieldCheck /> Check</Button> : null}
            {!published && canPublish ? <Button variant="destructive" onClick={() => setConfirmDelete(true)}><Trash2 /> Delete draft</Button> : null}
            {published ? (
              canPublish ? <Button variant="primary" disabled={!dirty} onClick={() => void saveRevision()} loading={revise.isPending}><Pencil /> Save as {nextLabel}</Button> : null
            ) : canPublish ? (
              <Button variant="primary" onClick={() => setConfirmPublish(true)}><Rocket /> Publish</Button>
            ) : null}
          </>
        }
      />
      {published ? (
        <Hint tone="sky" title={readOnly ? "Published versions are read-only" : `Edits save as ${nextLabel}`}>{readOnly ? "Runs pin this exact version." : `${wf.label} itself never changes — your edit becomes ${nextLabel} and goes live at once. Runs already started keep the version they began with.`}</Hint>
      ) : null}
      {/* Canvas gets most of the screen: nearly full viewport height on desktop, 65% of the screen on phones with the panel below. */}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_clamp(280px,24vw,360px)]">
        <div className="relative h-[65dvh] min-h-[420px] overflow-hidden rounded-2xl border border-line bg-canvas max-sm:-mx-4 max-sm:rounded-none max-sm:border-x-0 lg:h-[calc(100dvh-230px)] lg:min-h-[560px]">
          {!readOnly ? <ShapePalette onAdd={(s) => store.addNode(s)} /> : null}
          <FlowCanvas
            graph={graph}
            readOnly={readOnly}
            selectedId={selected?.id}
            decorate={decorate}
            onSelect={store.select}
            onMove={store.moveNodes}
            onConnect={store.connect}
            onRemoveEdge={store.removeEdge}
            onRemoveNode={store.removeNode}
          />
        </div>
        <aside className="flex flex-col gap-4 overflow-y-auto rounded-2xl border border-line bg-surface px-4 py-4 lg:h-[calc(100dvh-230px)] lg:min-h-[560px]">
          {selNode ? <NodePanel node={selNode} store={store} readOnly={readOnly} issues={byNode.get(selNode.id) ?? []} />
            : selEdge ? <EdgePanel edge={selEdge} store={store} readOnly={readOnly} />
            : (
              <div className="flex flex-col gap-3">
                <p className="m-0 text-[13px] text-fg-muted">{readOnly ? "Click a step to see its settings." : "Add steps from the toolbar, drag from a step’s bottom dot to connect it, then click a step to configure it."}</p>
                {issues.errors.length === 0 && issues.warnings.length === 0 ? (
                  <p className="m-0 flex items-center gap-1.5 text-[13px] text-success-text"><CheckCircle2 className="size-4" /> Ready to publish</p>
                ) : <ValidationList issues={issues} onPick={(id) => store.select({ kind: "node", id })} />}
              </div>
            )}
        </aside>
      </div>
      <ConfirmDialog
        open={confirmPublish}
        onOpenChange={setConfirmPublish}
        title={`Publish ${wf.label}?`}
        description="We’ll check the flow first. It becomes the live version for this item (the previous live one is superseded) and can be used to launch runs."
        confirmLabel="Check & publish"
        loading={validate.isPending || publish.isPending}
        onConfirm={doPublish}
      />
      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={`Delete draft ${wf.label}?`}
        description="The draft and its canvas are removed. Published versions are not affected."
        confirmLabel="Delete draft"
        destructive
        loading={remove.isPending}
        onConfirm={deleteDraft}
      />
      <VersionsSheet open={versionsOpen} onOpenChange={setVersionsOpen} workflowId={wf.id} currentId={wf.id} />
    </div>
  );
}
