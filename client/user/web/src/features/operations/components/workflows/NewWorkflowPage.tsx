"use client";

import { Check } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Button, Card, Combobox, Field, Hint, PageHeader, Skeleton } from "@/components/ui";
import { formatDate } from "@/core/dates";
import { cn } from "@/lib/utils";
import { useOpsItems } from "../../api/items";
import { useCreateWorkflow, useWorkflowLibrary, useWorkflows } from "../../api/workflows";
import { useOpsPath } from "../../paths";

type Source = { kind: "blank" } | { kind: "template"; key: string } | { kind: "copy" };

/**
 * /operations/workflows/new — a new version (v1, v2, …) for one item. Named automatically; start blank, from an
 * ISO template, or as a full independent copy of any item's workflow version.
 */
export function NewWorkflowPage() {
  const p = useOpsPath();
  const router = useRouter();
  const params = useSearchParams();
  const lib = useWorkflowLibrary();
  const tpl = params.get("template");
  const [source, setSource] = useState<Source>(tpl ? { kind: "template", key: tpl } : { kind: "blank" });
  const [itemId, setItemId] = useState<string | null>(params.get("item"));
  const [itemQ, setItemQ] = useState("");
  const [copyId, setCopyId] = useState<string | null>(null);
  const items = useOpsItems({ q: itemQ || undefined, limit: 30, offset: 0 });
  const all = useWorkflows({ all_versions: true });
  const create = useCreateWorkflow();
  const chosen = source.kind === "template" ? lib.data?.find((t) => t.key === source.key) : undefined;
  const draft = (all.data ?? []).find((w) => w.stock_item_id === itemId && w.status === "DRAFT");
  const ready = !!itemId && !draft && (source.kind !== "copy" || !!copyId);

  const submit = async () => {
    if (!itemId) return;
    const out = await create.mutateAsync({
      stock_item_id: itemId,
      from_library_key: source.kind === "template" ? source.key : null,
      copy_from_workflow_id: source.kind === "copy" ? copyId : null,
      iso_clause_ref: chosen?.iso_clause_ref ?? null,
    });
    router.push(p(`/workflows/${out.id}`));
  };
  const options: { source: Source; name: string; description: string; steps?: number }[] = [
    { source: { kind: "blank" }, name: "Blank canvas", description: "Start with an empty flow and add steps yourself." },
    { source: { kind: "copy" }, name: "Copy an existing workflow", description: "Copy every step and QC gate from any item’s version. The copy is independent." },
    ...(lib.data ?? []).map((t) => ({ source: { kind: "template", key: t.key } as Source, name: t.name, description: t.description, steps: t.graph_definition.nodes.length })),
  ];
  const same = (a: Source, b: Source) => a.kind === b.kind && (a.kind !== "template" || (b.kind === "template" && a.key === b.key));
  const copyOptions = (all.data ?? []).filter((w) => w.stock_item_id).map((w) => ({
    value: w.id,
    label: `${w.stock_item_name ?? "Item"} · ${w.label}`,
    hint: `${w.is_live ? "Live" : w.status === "DRAFT" ? "Draft" : "Superseded"} · ${w.node_count} steps · ${formatDate(w.created_at)}`,
  }));
  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        crumbs={[{ label: "Operations", href: p() }, { label: "Items & processes", href: p("/items") }, { label: "New workflow" }]}
        title="New workflow"
        description="Creates the item’s next version (v1, v2, …) as a draft. You can change every step afterwards."
        actions={<><Button onClick={() => router.back()}>Cancel</Button><Button variant="primary" disabled={!ready} loading={create.isPending} onClick={() => void submit()}>Create & open studio</Button></>}
      />
      <Card title="1 · Item">
        <Field label="Item it produces" required hint="The workflow belongs to this item for good">
          <Combobox value={itemId} onValueChange={setItemId} onSearch={setItemQ} loading={items.isFetching && !items.data}
            options={(items.data?.items ?? []).map((i) => ({ value: i.id, label: i.name, hint: i.sku_code ?? i.uom_primary }))} placeholder="Choose an item" />
        </Field>
        {draft ? (
          <Hint tone="warning" title={`This item already has a draft (${draft.label})`} className="mt-3">
            Publish or delete it first — an item can have only one draft. <a href={p(`/workflows/${draft.id}`)}>Open {draft.label}</a>
          </Hint>
        ) : null}
      </Card>
      <Card title="2 · Start from">
        {!lib.data ? <Skeleton className="h-28" /> : (
          <div role="radiogroup" aria-label="Start from" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {options.map((o) => {
              const active = same(o.source, source);
              return (
                <button key={o.source.kind === "template" ? o.source.key : o.source.kind} type="button" role="radio" aria-checked={active} onClick={() => setSource(o.source)}
                  className={cn("flex flex-col gap-1 rounded-xl border px-4 py-3 text-left", active ? "border-primary bg-primary-tint" : "border-line hover:border-line-strong")}>
                  <span className="flex items-center gap-2 text-[13.5px] font-semibold text-fg">{active ? <Check className="size-4 text-primary" /> : null}{o.name}</span>
                  <span className="text-xs text-fg-muted">{o.description}</span>
                  {o.steps ? <span className="text-xs text-fg-muted">{o.steps} steps</span> : null}
                </button>
              );
            })}
          </div>
        )}
        {source.kind === "copy" ? (
          <Field label="Workflow to copy" required hint="Any item, any version. Shows whether each one is live." className="mt-4">
            <Combobox value={copyId} onValueChange={setCopyId} loading={!all.data} options={copyOptions} placeholder="Choose a workflow version" />
          </Field>
        ) : null}
      </Card>
    </div>
  );
}
