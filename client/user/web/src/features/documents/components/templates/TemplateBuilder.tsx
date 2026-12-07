"use client";

import { ArrowDown, ArrowLeft, ArrowUp, Copy, CopyPlus, Eye, MousePointerClick, Plus, Settings2, Trash2, Braces } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useReducer, useState, type DragEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { Button, Combobox, ErrorState, Field, Hint, Input, Sheet, SheetContent, Skeleton, Tabs, TabsContent, TabsList, TabsTrigger, Textarea } from "@/components/ui";
import { describeError } from "@/core/api/error-messages";
import { useCan } from "@/core/permissions/Can";
import { useShortcut, useShortcutScope } from "@/core/shortcuts/registry";
import { cn } from "@/lib/utils";
import { useRunContext, useRunOptions } from "../../api/context";
import { useCloneTemplate, usePreviewTemplate, useTemplate, useTemplateTokens, useUpdateTemplate, type TemplateOut } from "../../api/templates";
import { BLOCK_LABELS, blocksReducer, cloneBlock, normalizeBlocks, text, tokensIn, type BlockAction, type BlockType, type ReportBlock } from "../../lib/blocks";
import { DRAG_MOVE, DRAG_NEW, ELEMENTS, PALETTE_BY_KEY, SECTIONS, type PaletteItem } from "../../lib/palette";
import { useDocsPath } from "../../paths";
import { EDITORS } from "../blocks/BlockEditor";
import { renderBlock } from "../blocks/BlockView";
import { A4Viewport } from "../blocks/A4Viewport";
import { PagedDocument } from "../blocks/PageFrame";
import { useFillHeight } from "../shared/SplitPane";

const bare = (t: string) => t.replace(/^\{\{\s*|\s*\}\}$/g, "");

/** /documents/templates/[id] — A4 page designer: the sheet on the left, one side panel (add · edit · fields · preview). */
export function TemplateBuilder({ templateId }: { templateId: string }) {
  const t = useTemplate(templateId);
  if (t.isError) return <ErrorState message={describeError(t.error)} onRetry={() => void t.refetch()} />;
  if (!t.data) return <Skeleton className="h-[70vh]" />;
  return <Designer key={t.data.id} tpl={t.data} />;
}

function Designer({ tpl }: { tpl: TemplateOut }) {
  const d = useDocsPath();
  const router = useRouter();
  const canWrite = useCan("documents.templates", "WRITE");
  const readOnly = tpl.is_system_default || !canWrite;
  const [blocks, dispatch] = useReducer(blocksReducer, tpl.content_schema, normalizeBlocks);
  const [name, setName] = useState(tpl.name);
  const [description, setDescription] = useState(tpl.description ?? "");
  const [selected, setSelected] = useState<string | null>(null);
  const [sheet, setSheet] = useState<"add" | "edit" | null>(null); // mobile drawers
  const [rendered, setRendered] = useState<{ blocks: ReportBlock[]; warnings: string[] } | null>(null);
  const [ref, height] = useFillHeight();
  const save = useUpdateTemplate(tpl.id, { silent: true });
  const clone = useCloneTemplate();
  const [saved, setSaved] = useState(() => JSON.stringify([normalizeBlocks(tpl.content_schema), tpl.name, tpl.description ?? ""]));
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const snap = JSON.stringify([blocks, name, description]);
  const dirty = !readOnly && snap !== saved;
  const sel = blocks.find((b) => b.id === selected) ?? null;

  const flush = useCallback(async () => {
    if (!dirty) return true;
    setState("saving");
    try {
      await save.mutateAsync({ name: name.trim() || tpl.name, description: description || null, content_schema: { blocks } });
      setSaved(snap);
      setState("saved");
      return true;
    } catch {
      setState("error");
      return false;
    }
  }, [dirty, save, name, tpl.name, description, blocks, snap]);

  useEffect(() => {
    if (!dirty) return;
    const t = setTimeout(() => void flush(), 1500);
    return () => clearTimeout(t);
  }, [dirty, flush]);
  useShortcutScope("template-designer");
  useShortcut("ctrl+s", () => void flush(), { scope: "template-designer", description: "Save template", allowInInputs: true });

  const add = (item: PaletteItem, index?: number) => {
    if (readOnly) return;
    const made = item.make();
    let at = index ?? (sel ? blocks.indexOf(sel) + 1 : blocks.length);
    for (const b of made) dispatch({ type: "insert", block: b, index: at++ });
    setSelected(made[made.length - 1]!.id);
    setSheet(null);
    setRendered(null);
  };
  const act = (a: BlockAction) => { dispatch(a); setRendered(null); };
  const insertToken = (token: string) => {
    const s = `{{${bare(token)}}}`;
    if (sel && (sel.type === "heading" || sel.type === "paragraph") && !readOnly) {
      act({ type: "update", id: sel.id, data: { ...(sel.data as object), text: `${text(sel)}${text(sel) && !text(sel).endsWith(" ") ? " " : ""}${s}` } });
      toast.success(`Added ${s}`);
      return;
    }
    void navigator.clipboard.writeText(s).then(() => toast.success(`Copied ${s}`, { description: "Paste it into any text field" }), () => toast.message(s));
  };

  const status = readOnly ? (tpl.is_system_default ? "Standard template · read-only" : "View only")
    : state === "saving" ? "Saving…" : state === "error" ? "Couldn’t save — retrying on the next change" : dirty ? "Unsaved changes" : "All changes saved";

  const palette = <Palette disabled={readOnly} onAdd={(i) => add(i)} />;
  const panel = (
    <SidePanel key={sel?.id ?? "none"} palette={palette} tpl={tpl} readOnly={readOnly} sel={sel} name={name} setName={setName} description={description} setDescription={setDescription}
      act={act} onInsertToken={insertToken} used={new Set(tokensIn(blocks))} onRendered={setRendered} flush={flush} />
  );

  return (
    <div className="flex flex-col gap-3">
      <header className="flex flex-wrap items-center gap-2">
        <Button size="icon" variant="ghost" aria-label="Back to templates" onClick={() => router.push(d("/templates"))}><ArrowLeft /></Button>
        <div className="flex min-w-0 flex-1 flex-col">
          <input aria-label="Template name" value={name} disabled={readOnly} onChange={(e) => setName(e.target.value)}
            className="min-w-0 truncate rounded-md bg-transparent px-1 text-lg font-semibold text-fg outline-none hover:bg-subtle focus:bg-subtle disabled:hover:bg-transparent" />
          <span className="px-1 text-xs text-fg-muted" aria-live="polite">{status}</span>
        </div>
        {readOnly ? (canWrite ? <Button variant="primary" loading={clone.isPending} onClick={async () => router.push(d(`/templates/${(await clone.mutateAsync(tpl.id)).id}`))}><Copy /> Clone to edit</Button> : null)
          : <Button variant="primary" loading={state === "saving"} disabled={!dirty} onClick={() => void flush()}>Save</Button>}
      </header>

      <div ref={ref} className="grid min-h-0 gap-3 lg:grid-cols-[minmax(0,1fr)_340px]" style={height ? { height } : undefined}>

        <Canvas blocks={rendered?.blocks ?? blocks} preview={Boolean(rendered)} readOnly={readOnly || Boolean(rendered)} selected={selected}
          onSelect={(id) => { setSelected(id); }} onEdit={(id) => { setSelected(id); setSheet("edit"); }}
          onDropNew={(key, index) => { const item = PALETTE_BY_KEY.get(key); if (item) add(item, index); }}
          act={act} onExitPreview={() => setRendered(null)} warnings={rendered?.warnings ?? []} />

        <aside aria-label="Properties" className="hidden min-h-0 overflow-y-auto rounded-xl border border-line bg-surface lg:block">{panel}</aside>
      </div>

      {/* mobile: bottom action bar + drawers */}
      <nav aria-label="Designer tools" className="sticky bottom-2 z-10 mx-auto flex gap-1 rounded-full border border-line bg-surface p-1 shadow-pop lg:hidden">
        {!readOnly ? <Button size="sm" variant="primary" className="rounded-full" onClick={() => setSheet("add")}><Plus /> Add</Button> : null}
        <Button size="sm" variant="ghost" className="rounded-full" onClick={() => setSheet("edit")}><Settings2 /> {sel ? "Edit element" : "Details & fields"}</Button>
      </nav>
      <Sheet open={sheet === "add"} onOpenChange={(o) => setSheet(o ? "add" : null)}>
        <SheetContent title="Add to page" width={340}>{palette}</SheetContent>
      </Sheet>
      <Sheet open={sheet === "edit"} onOpenChange={(o) => setSheet(o ? "edit" : null)}>
        <SheetContent title={sel ? BLOCK_LABELS[sel.type as BlockType] ?? "Element" : "Template"} width={380} className="[&>div:nth-child(2)]:p-0">{panel}</SheetContent>
      </Sheet>
    </div>
  );
}

/* ------------------------------------------------------------------ palette */
function Palette({ disabled, onAdd }: { disabled: boolean; onAdd: (i: PaletteItem) => void }) {
  const tile = (i: PaletteItem, wide = false) => (
    <li key={i.key}>
      <button type="button" disabled={disabled} draggable={!disabled} title={i.hint}
        onDragStart={(e) => { e.dataTransfer.setData(DRAG_NEW, i.key); e.dataTransfer.effectAllowed = "copy"; }}
        onClick={() => onAdd(i)}
        className={cn("flex w-full cursor-grab items-center gap-2 rounded-lg border border-line bg-surface text-left text-[12.5px] text-fg-2 transition-colors hover:border-primary/40 hover:bg-primary-tint active:cursor-grabbing disabled:cursor-not-allowed disabled:opacity-50",
          wide ? "px-2.5 py-2" : "flex-col justify-center gap-1 px-1.5 py-2.5 text-center")}>
        <i.icon className={cn("flex-none text-primary", wide ? "size-4" : "size-[18px]")} aria-hidden />
        {wide ? <span className="flex min-w-0 flex-col"><span className="truncate font-medium text-fg">{i.label}</span><span className="truncate text-[11px] text-fg-muted">{i.hint}</span></span> : <span className="leading-tight font-medium">{i.label}</span>}
      </button>
    </li>
  );
  return (
    <div className="flex flex-col gap-4">
      <p className="m-0 flex items-center gap-1.5 text-[11.5px] text-fg-muted"><MousePointerClick className="size-3.5" aria-hidden /> Drag onto the page, or tap to add below the selected element.</p>
      {ELEMENTS.map((g) => (
        <section key={g.group} aria-label={g.group} className="flex flex-col gap-1.5">
          <h3 className="m-0 text-[11px] font-semibold tracking-wide text-fg-muted uppercase">{g.group}</h3>
          <ul className="m-0 grid list-none grid-cols-2 gap-1.5 p-0">{g.items.map((i) => tile(i))}</ul>
        </section>
      ))}
      <section aria-label="Ready-made sections" className="flex flex-col gap-1.5">
        <h3 className="m-0 text-[11px] font-semibold tracking-wide text-fg-muted uppercase">Ready-made sections</h3>
        <ul className="m-0 flex list-none flex-col gap-1.5 p-0">{SECTIONS.map((i) => tile(i, true))}</ul>
      </section>
    </div>
  );
}

/* ------------------------------------------------------------------ canvas */
function Canvas({ blocks, preview, readOnly, selected, onSelect, onEdit, onDropNew, act, onExitPreview, warnings }: {
  blocks: ReportBlock[]; preview: boolean; readOnly: boolean; selected: string | null; onSelect: (id: string | null) => void; onEdit: (id: string) => void;
  onDropNew: (key: string, index: number) => void; act: (a: BlockAction) => void; onExitPreview: () => void; warnings: string[];
}) {
  const [over, setOver] = useState<number | null>(null);
  const drop = (index: number) => (e: DragEvent) => {
    e.preventDefault();
    setOver(null);
    const key = e.dataTransfer.getData(DRAG_NEW);
    const id = e.dataTransfer.getData(DRAG_MOVE);
    if (key) onDropNew(key, index);
    else if (id) act({ type: "moveTo", id, index });
  };
  const zone = (index: number, tall = false): ReactNode => readOnly ? null : (
    <div key={`z${index}`} aria-hidden onDragOver={(e) => { e.preventDefault(); setOver(index); }} onDragLeave={() => setOver((o) => (o === index ? null : o))} onDrop={drop(index)}
      className={cn("-my-1.5 flex items-center transition-all", tall ? "min-h-40 flex-1" : "h-3", over === index && !tall && "h-8")}>
      <span className={cn("w-full rounded-full transition-all", over === index ? "h-1 bg-primary" : "h-0", tall && "hidden")} />
      {tall ? (
        <span className={cn("grid h-full min-h-40 w-full place-items-center rounded-lg border-2 border-dashed text-center text-[13px] text-fg-muted", over === index ? "border-primary bg-primary-tint" : "border-line-strong")}>
          <span>Drag elements here from <strong>Add</strong><br /><span className="text-[11.5px]">or tap one to drop it in</span></span>
        </span>
      ) : null}
    </div>
  );

  return (
    <section aria-label="A4 page" className="flex min-h-[60vh] min-w-0 flex-col overflow-hidden rounded-xl border border-line bg-canvas lg:min-h-0" onClick={() => onSelect(null)}>
      {preview ? (
        <div className="flex flex-wrap items-center gap-2 border-b border-line bg-sky-tint px-3 py-2 text-[12.5px] text-sky-text">
          <Eye className="size-4" aria-hidden /> <span className="flex-1">Preview with real data — read-only</span>
          <Button size="sm" onClick={onExitPreview}>Back to design</Button>
        </div>
      ) : null}
      {warnings.length ? <Hint tone="warning" title="Unknown fields render empty" className="m-3">{warnings.join(" · ")}</Hint> : null}
      <div className="min-h-0 flex-1">
        <A4Viewport fill>
        <PagedDocument bodyClassName="gap-0" items={blocks.length === 0 ? [{ key: "empty", node: zone(0, true) }] : [
          ...blocks.map((b, i) => ({
            key: b.id, breakAfter: b.type === "page_break",
            node: (
              <div className="flex flex-col">
                {zone(i)}
                <Block b={b} index={i} count={blocks.length} active={selected === b.id} readOnly={readOnly}
                  onSelect={() => onSelect(b.id)} onEdit={() => onEdit(b.id)} act={act} />
              </div>
            ),
          })),
          { key: "end", node: zone(blocks.length) },
        ]} />
        </A4Viewport>
      </div>
    </section>
  );
}

function Block({ b, index, count, active, readOnly, onSelect, onEdit, act }: {
  b: ReportBlock; index: number; count: number; active: boolean; readOnly: boolean; onSelect: () => void; onEdit: () => void; act: (a: BlockAction) => void;
}) {
  const label = BLOCK_LABELS[b.type as BlockType] ?? b.type;
  return (
    <div role="button" tabIndex={0} aria-label={`${label}${active ? " (selected)" : ""}`} aria-pressed={active}
      draggable={!readOnly} onDragStart={(e) => { e.stopPropagation(); e.dataTransfer.setData(DRAG_MOVE, b.id); e.dataTransfer.effectAllowed = "move"; }}
      onClick={(e) => { e.stopPropagation(); onSelect(); }} onDoubleClick={(e) => { e.stopPropagation(); onEdit(); }}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        if (e.key === "Enter") { e.preventDefault(); onEdit(); }
        if (!readOnly && (e.key === "Delete" || e.key === "Backspace")) { e.preventDefault(); act({ type: "remove", id: b.id }); }
        if (!readOnly && e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) { e.preventDefault(); act({ type: "move", id: b.id, dir: e.key === "ArrowUp" ? -1 : 1 }); }
      }}
      className={cn("group relative rounded-md px-2 py-1.5 outline-none transition-shadow",
        readOnly ? "" : "cursor-pointer hover:ring-1 hover:ring-primary/40 focus-visible:ring-2 focus-visible:ring-primary",
        active && "ring-2 ring-primary")}>
      {active && !readOnly ? (
        <span className="absolute -top-3.5 right-1 z-10 flex items-center gap-0.5 rounded-md border border-line bg-surface p-0.5 shadow-pop" onClick={(e) => e.stopPropagation()}>
          <span className="px-1.5 text-[10.5px] font-semibold text-primary-text uppercase">{label}</span>
          <Button size="icon-sm" variant="ghost" aria-label="Move up" disabled={index === 0} onClick={() => act({ type: "move", id: b.id, dir: -1 })}><ArrowUp /></Button>
          <Button size="icon-sm" variant="ghost" aria-label="Move down" disabled={index === count - 1} onClick={() => act({ type: "move", id: b.id, dir: 1 })}><ArrowDown /></Button>
          <Button size="icon-sm" variant="ghost" aria-label="Duplicate" onClick={() => act({ type: "insert", block: cloneBlock(b), index: index + 1 })}><CopyPlus /></Button>
          <Button size="icon-sm" variant="ghost" aria-label={`Delete ${label}`} onClick={() => act({ type: "remove", id: b.id })}><Trash2 /></Button>
        </span>
      ) : null}
      {isEmpty(b) ? <span className="text-fg-faint italic">Empty {label.toLowerCase()} — {readOnly ? "" : "double-click to edit"}</span> : renderBlock(b, undefined, readOnly ? undefined : (data) => act({ type: "update", id: b.id, data }))}
    </div>
  );
}

const isEmpty = (b: ReportBlock) => (b.type === "heading" || b.type === "paragraph") && !text(b).trim();

/* ------------------------------------------------------------------ side panel */
function SidePanel({ palette, tpl, readOnly, sel, name, setName, description, setDescription, act, onInsertToken, used, onRendered, flush }: {
  palette: ReactNode; tpl: TemplateOut; readOnly: boolean; sel: ReportBlock | null; name: string; setName: (v: string) => void; description: string; setDescription: (v: string) => void;
  act: (a: BlockAction) => void; onInsertToken: (t: string) => void; used: Set<string>; onRendered: (r: { blocks: ReportBlock[]; warnings: string[] }) => void; flush: () => Promise<boolean>;
}) {
  // remounted per selection (key): a picked element opens its settings, otherwise the palette
  const [tab, setTab] = useState(sel || readOnly ? "element" : "add");
  const Editor = sel ? EDITORS[sel.type] : undefined;
  return (
    <Tabs value={tab} onValueChange={setTab} className="flex flex-col">
      <TabsList className="sticky top-0 z-[1] mx-3 mt-3 grid grid-cols-4 bg-surface [&>button]:px-1 [&>button]:text-[12.5px]">
        <TabsTrigger value="add" disabled={readOnly}><Plus className="size-3.5" /> Add</TabsTrigger>
        <TabsTrigger value="element">{sel ? "Edit" : "Details"}</TabsTrigger>
        <TabsTrigger value="fields"><Braces className="size-3.5" /> Fields</TabsTrigger>
        <TabsTrigger value="preview"><Eye className="size-3.5" /> Preview</TabsTrigger>
      </TabsList>
      <TabsContent value="add" className="p-3">{palette}</TabsContent>
      <TabsContent value="element" className="flex flex-col gap-3 p-3">
        {sel ? (
          <>
            <p className="m-0 text-[11px] font-semibold tracking-wide text-fg-muted uppercase">{BLOCK_LABELS[sel.type as BlockType] ?? sel.type}</p>
            {Editor ? <fieldset disabled={readOnly} className="min-w-0"><Editor block={sel} onChange={(data) => act({ type: "update", id: sel.id, data })} /></fieldset>
              : <p className="m-0 text-[12.5px] text-fg-muted">This element has no settings.</p>}
            {sel.type === "heading" || sel.type === "paragraph" ? <p className="m-0 text-[11.5px] text-fg-muted">Tip: open <strong>Fields</strong> and tap one to insert it here.</p> : null}
          </>
        ) : (
          <>
            <Field label="Name" required><Input disabled={readOnly} value={name} onChange={(e) => setName(e.target.value)} /></Field>
            <Field label="When to use it" hint="Shown on the template card and in Operations"><Textarea disabled={readOnly} value={description} onChange={(e) => setDescription(e.target.value)} rows={3} /></Field>
            <Hint tone="sky" title="Fixed on every page">The border, your company name & logo (top-left) and the date (top-right) are added automatically.</Hint>
            <p className="m-0 text-[12px] text-fg-muted">Select an element on the page to edit it. {tpl.is_system_default ? "Standard templates are read-only — clone one to adapt it." : ""}</p>
          </>
        )}
      </TabsContent>
      <TabsContent value="fields" className="p-3"><FieldsList used={used} onPick={onInsertToken} canInsert={Boolean(sel && (sel.type === "heading" || sel.type === "paragraph") && !readOnly)} /></TabsContent>
      <TabsContent value="preview" className="p-3"><PreviewPanel tplId={tpl.id} readOnly={readOnly} flush={flush} onRendered={onRendered} /></TabsContent>
    </Tabs>
  );
}

function FieldsList({ used, onPick, canInsert }: { used: Set<string>; onPick: (t: string) => void; canInsert: boolean }) {
  const tokens = useTemplateTokens();
  const [q, setQ] = useState("");
  if (!tokens.data) return <Skeleton className="h-40" />;
  const list = tokens.data.filter((k) => `${k.label} ${k.token} ${k.group}`.toLowerCase().includes(q.toLowerCase()));
  const groups = Object.entries(list.reduce<Record<string, typeof list>>((m, k) => ({ ...m, [k.group]: [...(m[k.group] ?? []), k] }), {}));
  return (
    <div className="flex flex-col gap-3">
      <p className="m-0 text-[11.5px] text-fg-muted">{canInsert ? "Tap a field to insert it into the selected text." : "Tap to copy, then paste into any text."} Fields fill in from the run, step, item and accounts.</p>
      <Input aria-label="Search fields" placeholder="Search fields" value={q} onChange={(e) => setQ(e.target.value)} />
      {groups.map(([g, items]) => (
        <section key={g} aria-label={g} className="flex flex-col gap-0.5">
          <h3 className="m-0 text-[11px] font-semibold tracking-wide text-fg-muted uppercase">{g}</h3>
          {items.map((k) => (
            <button key={k.token} type="button" onClick={() => onPick(k.token)} title={`e.g. ${k.sample}`}
              className="flex items-center justify-between gap-2 rounded-md px-2 py-1 text-left text-[12.5px] hover:bg-subtle">
              <span className="truncate text-fg-2">{k.label}</span>
              <code className={cn("truncate text-[11px]", used.has(bare(k.token)) ? "text-primary-text" : "text-fg-muted")}>{k.token}</code>
            </button>
          ))}
        </section>
      ))}
    </div>
  );
}

function PreviewPanel({ tplId, readOnly, flush, onRendered }: { tplId: string; readOnly: boolean; flush: () => Promise<boolean>; onRendered: (r: { blocks: ReportBlock[]; warnings: string[] }) => void }) {
  const preview = usePreviewTemplate(tplId);
  const [runQ, setRunQ] = useState("");
  const runs = useRunOptions(runQ);
  const [runId, setRunId] = useState<string | null>(null);
  const run = useRunContext(runId);
  const go = async () => {
    if (!readOnly && !(await flush())) return;
    const step = run.data?.steps.find((s) => s.executed_at) ?? run.data?.steps[0];
    const out = await preview.mutateAsync({ period_run_id: runId, step_id: step?.id ?? null, stock_item_id: run.data?.stock_item_id ?? null });
    onRendered({ blocks: normalizeBlocks(out.rich_content), warnings: out.warnings });
  };
  return (
    <div className="flex flex-col gap-3">
      <p className="m-0 text-[12px] text-fg-muted">See the page filled in with a real production run. Without a run, company and date fields still fill in.</p>
      <Combobox value={runId} onValueChange={setRunId} onSearch={setRunQ} placeholder="Pick a run (optional)" options={(runs.data?.items ?? []).map((r) => ({ value: r.id, label: r.run_title }))} />
      <Button variant="primary" loading={preview.isPending} onClick={() => void go()}><Eye /> Show preview</Button>
    </div>
  );
}
