"use client";

import { ArrowLeft, ArrowRight, Boxes, Check, ClipboardList, Cog, FileImage, FileUp, Package, Plus, Receipt, SlidersHorizontal, Trash2, type LucideIcon } from "lucide-react";
import { useRef, useState } from "react";
import { Controller, useFieldArray } from "react-hook-form";
import { Button, DecimalInput, Dialog, DialogContent, Field, FieldRow, IconTile, Input, NativeSelect, StepDots } from "@/components/ui";
import type { Schemas } from "@/core/api/types";
import { applyServerErrors, useZodForm } from "@/core/forms";
import { useCan } from "@/core/permissions/Can";
import { validateFile } from "@/core/upload";
import { cn } from "@/lib/utils";
import { GST_RATES, UOMS } from "../components/Selects";
import { StockItemPicker } from "../components/StockItemPicker";
import { useStockGroups, useUploadDiagram } from "./api";
import { emptyItem, FIELD_STEP, fromItem, itemSchema, toItemIn, VALUATION_METHODS, type ItemForm } from "./item-schema";
import { SpecsEditor } from "./SpecsEditor";

export type ItemKind = "item" | "process";
type StepKey = "basics" | "drawing" | "specs" | "bom" | "tax";
interface StepDef { key: StepKey; title: string; description: string; icon: LucideIcon }

const DIAGRAM_TYPES = ["application/pdf", "image/png", "image/jpeg", "image/webp"];
const STEP_FIELDS: Partial<Record<StepKey, (keyof ItemForm)[]>> = {
  basics: ["name", "sku_code", "stock_group_id", "unit_price", "uom_primary", "uom_alternate", "uom_conversion_factor"],
  tax: ["hsn_sac_code", "gst_rate", "valuation_method", "opening_qty", "opening_rate", "reorder_level"],
};

function stepsFor(kind: ItemKind, withBom: boolean): StepDef[] {
  if (kind === "process") {
    return [
      { key: "basics", title: "Basics", description: "Name, code, price and the unit you count jobs in", icon: ClipboardList },
      { key: "drawing", title: "Reference", description: "Optional · work instruction or drawing for the process", icon: FileImage },
      { key: "specs", title: "Specs", description: "Shown on run steps and available as report tokens", icon: SlidersHorizontal },
      { key: "tax", title: "Tax", description: "SAC code and GST used when you bill this work", icon: Receipt },
    ];
  }
  return [
    { key: "basics", title: "Basics", description: "Name, group, price and the units you count it in", icon: ClipboardList },
    { key: "drawing", title: "Drawing", description: "Optional · PDF or image of the engineering drawing", icon: FileImage },
    { key: "specs", title: "Specs", description: "Shown on run steps and available as report tokens", icon: SlidersHorizontal },
    ...(withBom ? [{ key: "bom" as const, title: "Bill of materials", description: "Components consumed per unit produced (Manufacturing Journal)", icon: Boxes }] : []),
    { key: "tax", title: "Tax & stock", description: "Statutory details, valuation, reorder level and opening stock", icon: Receipt },
  ];
}

/** Keeps a saved unit that is not in the standard list selectable. */
const unitOptions = (current: string) => (current && !UOMS.includes(current) ? [current, ...UOMS] : UOMS);

/**
 * The one create/edit popup for stock items and standalone processes, used by Accounts › Stock items and
 * Operations › Items & processes. Callers pass `onSave` so each module keeps its own endpoint and permission;
 * full screen on phones, fixed height elsewhere so long spec / BOM lists scroll inside.
 */
export function ItemWizard({
  kind, item, initialName, open, onOpenChange, onSave, saving,
}: {
  kind: ItemKind;
  item?: Schemas["StockItemOut"];
  initialName?: string;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  /** Persist the body; throw to keep the popup open (server field errors are mapped onto the form). */
  onSave: (body: Schemas["StockItemIn"]) => Promise<unknown>;
  saving?: boolean;
}) {
  const isProcess = kind === "process";
  // Groups and BOM components come from Accounts masters; hide them for users who cannot read those.
  const canMasters = useCan("accounts.inventory_masters", "READ");
  const groups = useStockGroups(canMasters && !isProcess);
  const upload = useUploadDiagram();
  const fileRef = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState(0);
  const [dir, setDir] = useState<1 | -1>(1);
  const [fileName, setFileName] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const steps = stepsFor(kind, canMasters);
  const last = step === steps.length - 1;
  const noun = isProcess ? "process" : "item";
  const go = (to: number) => { setDir(to > step ? 1 : -1); setStep(to); };

  const form = useZodForm(itemSchema, {
    defaultValues: item ? fromItem(item) : emptyItem(initialName ?? "", isProcess ? "STANDALONE_PROCESS" : "STOCK_ITEM"),
  });
  const { register, control, watch, setValue, formState: { errors } } = form;
  const bom = useFieldArray({ control, name: "bom" });
  const alt = watch("uom_alternate");
  const unit = watch("uom_primary");

  const pickFile = async (file: File | undefined) => {
    if (!file) return;
    const err = validateFile(file, { types: DIAGRAM_TYPES });
    setFileError(err);
    if (err) return;
    setValue("diagram_storage_key", await upload.mutateAsync(file));
    setFileName(file.name);
  };

  const submit = form.handleSubmit(async (v) => {
    try {
      await onSave(toItemIn(v));
      onOpenChange(false);
    } catch (e) {
      applyServerErrors(form, e);
      const bad = (Object.keys(form.formState.errors) as (keyof ItemForm)[]).map((f) => FIELD_STEP[f]).find(Boolean);
      go(Math.max(0, steps.findIndex((s) => s.key === (bad ?? "basics"))));
    }
  }, (errs) => {
    const bad = (Object.keys(errs) as (keyof ItemForm)[]).map((f) => FIELD_STEP[f]).find(Boolean);
    if (bad) go(Math.max(0, steps.findIndex((s) => s.key === bad)));
  });

  const cur = steps[step]!;
  const next = async () => {
    const fields = STEP_FIELDS[cur.key];
    if (fields && !(await form.trigger(fields))) return;
    if (last) void submit();
    else go(step + 1);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        size="lg"
        title={<span className="flex items-center gap-3 text-[19px] font-semibold tracking-[-0.2px]"><IconTile icon={isProcess ? Cog : Package} tone={isProcess ? "violet" : "sky"} size={42} />{item ? `Edit ${noun}` : `Create ${noun}`}</span>}
        description={item ? item.name : `${steps.length} short steps · you can change everything later`}
        headerExtra={<StepDots steps={steps.map((s) => s.title)} current={step} onSelect={go} />}
        className="max-sm:top-0 max-sm:left-0 max-sm:h-dvh max-sm:max-h-none max-sm:w-full max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-none max-sm:border-0 sm:h-[min(88vh,700px)] sm:max-h-none sm:border-2"
        footer={
          <div className="flex w-full items-center gap-2">
            <span className="flex-1" />
            {step > 0 ? <Button onClick={() => go(step - 1)}><ArrowLeft /> Back</Button> : <Button onClick={() => onOpenChange(false)}>Cancel</Button>}
            <Button variant="primary" loading={saving} disabled={upload.isPending} onClick={() => void next()}>
              {last ? <><Check /> {item ? "Save changes" : `Create ${noun}`}</> : <>Next <ArrowRight /></>}
            </Button>
          </div>
        }
      >
        <form onSubmit={(e) => { e.preventDefault(); e.stopPropagation(); void next(); }} noValidate key={step} className={cn("flex flex-col gap-4", dir > 0 ? "animate-step-next" : "animate-step-back")}>
          {/* Sticky so the heading stays put while a long specs / BOM list scrolls under it. */}
          <div className="sticky -top-4 z-10 -mx-5 -mt-4 flex flex-col gap-1 bg-surface px-5 pt-4 pb-3">
            <h3 className="m-0 flex items-center gap-2 text-[18px] font-semibold text-fg">
              <span className="tabular text-fg-muted">{step + 1}.</span>
              {cur.title}
              <cur.icon className="size-[18px] text-fg" strokeWidth={2.2} aria-hidden />
            </h3>
            <p className="m-0 text-[13px] text-fg-muted">{cur.description}</p>
          </div>
          <div className="flex flex-col gap-5 rounded-2xl border-2 border-line p-4 sm:p-5">
            {cur.key === "basics" ? (
              <>
                <FieldRow className="gap-5">
                  <Field label="Name" required error={errors.name?.message}>
                    <Input {...register("name")} autoFocus placeholder={isProcess ? "Heat treatment · batch" : "Component 1 · Flange 80NB"} />
                  </Field>
                  <Field label="Code / SKU" error={errors.sku_code?.message}><Input {...register("sku_code")} placeholder={isProcess ? "PR-HT-01" : "FG-C1-080"} /></Field>
                </FieldRow>
                <FieldRow className="gap-5">
                  <Field label="Unit price" required error={errors.unit_price?.message} hint={`Per ${unit || "unit"}, before GST`}>
                    <Controller control={control} name="unit_price" render={({ field }) => (
                      <DecimalInput prefix="₹" decimals={4} placeholder="0.00" value={field.value} onValueChange={(v) => field.onChange(v ?? "")} aria-invalid={errors.unit_price ? true : undefined} />
                    )} />
                  </Field>
                  {!isProcess && canMasters ? (
                    <Field label="Stock group">
                      <NativeSelect {...register("stock_group_id")}><option value="">Primary</option>{(groups.data ?? []).map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</NativeSelect>
                    </Field>
                  ) : <span className="max-sm:hidden" />}
                </FieldRow>
                <FieldRow className="gap-5">
                  <Field label="Unit" required error={errors.uom_primary?.message}>
                    <NativeSelect {...register("uom_primary")}>{unitOptions(unit).map((u) => <option key={u}>{u}</option>)}</NativeSelect>
                  </Field>
                  {!isProcess ? (
                    <Field label="Alternate unit">
                      <NativeSelect {...register("uom_alternate")}><option value="">None</option>{UOMS.map((u) => <option key={u}>{u}</option>)}</NativeSelect>
                    </Field>
                  ) : <span className="max-sm:hidden" />}
                </FieldRow>
                {!isProcess && alt ? (
                  <Field label={`${unit} per ${alt}`} error={errors.uom_conversion_factor?.message}>
                    <Input inputMode="decimal" placeholder="e.g. 12" {...register("uom_conversion_factor")} />
                  </Field>
                ) : null}
                <div className={cn("flex items-start gap-2.5 rounded-xl px-3.5 py-3 text-[12.5px]", isProcess ? "bg-violet-tint text-violet-text" : "bg-sky-tint text-sky-text")}>
                  {isProcess ? <Cog className="mt-0.5 size-4 flex-none" aria-hidden /> : <Package className="mt-0.5 size-4 flex-none" aria-hidden />}
                  {isProcess ? "For maintenance, R&D or job work — counted in your own unit, not in stock." : "One record for Accounts and Operations — stock, vouchers and runs all use it."}
                </div>
              </>
            ) : null}

            {cur.key === "drawing" ? (
              <div className="flex flex-col gap-2">
                <input ref={fileRef} type="file" accept={DIAGRAM_TYPES.join(",")} className="sr-only" onChange={(e) => void pickFile(e.target.files?.[0])} aria-label="Drawing file" />
                <button type="button" onClick={() => fileRef.current?.click()} className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-line-strong bg-canvas px-4 py-10 text-[13px] text-fg-muted hover:bg-subtle">
                  <span className="grid size-10 place-items-center rounded-full bg-surface text-fg shadow-xs"><FileUp className="size-5" aria-hidden /></span>
                  <span className="font-semibold text-fg">
                    {upload.isPending ? "Uploading…" : fileName ? `Attached: ${fileName}` : item?.diagram_url ? "A file is attached · choose one to replace it" : "Choose a file"}
                  </span>
                  PDF, PNG, JPG or WebP
                </button>
                {fileError ? <p className="m-0 text-xs text-danger-text">{fileError}</p> : null}
              </div>
            ) : null}

            {cur.key === "specs" ? (
              <Controller control={control} name="custom_fields" render={({ field }) => <SpecsEditor value={field.value} onChange={field.onChange} />} />
            ) : null}

            {cur.key === "bom" ? (
              <div className="flex flex-col gap-2.5">
                {bom.fields.length === 0 ? <p className="m-0 text-[13px] text-fg-muted">No components yet. Add the raw materials or parts used to make one {unit || "unit"}.</p> : null}
                {bom.fields.map((f, i) => (
                  <div key={f.id} className="grid animate-step-next grid-cols-[minmax(0,1fr)_36px] gap-2 rounded-xl border border-line p-3 sm:grid-cols-[minmax(0,1fr)_120px_100px_36px] sm:items-end">
                    <Field label="Component" className="max-sm:col-span-1">
                      <div className="rounded-lg border border-line"><Controller control={control} name={`bom.${i}.raw_item_id`} render={({ field }) => <StockItemPicker value={field.value || null} onChange={(it) => field.onChange(it.id)} placeholder="Search items" aria-label="Component" />} /></div>
                    </Field>
                    <Button size="icon" variant="ghost" aria-label="Remove component" className="sm:order-last" onClick={() => bom.remove(i)}><Trash2 /></Button>
                    <Field label="Qty / unit"><Input inputMode="decimal" placeholder="1" {...register(`bom.${i}.qty_per_unit`)} /></Field>
                    <Field label="Scrap %"><Input inputMode="decimal" placeholder="0" {...register(`bom.${i}.scrap_pct`)} /></Field>
                  </div>
                ))}
                <div><Button onClick={() => bom.append({ raw_item_id: "", qty_per_unit: "", scrap_pct: "" })}><Plus /> Add component</Button></div>
              </div>
            ) : null}

            {cur.key === "tax" ? (
              <>
                <FieldRow className="gap-5">
                  <Field label={isProcess ? "SAC" : "HSN / SAC"} error={errors.hsn_sac_code?.message}><Input {...register("hsn_sac_code")} inputMode="numeric" placeholder={isProcess ? "9988" : "7307"} /></Field>
                  <Field label="GST rate"><NativeSelect {...register("gst_rate")}>{GST_RATES.map((g) => <option key={g} value={g}>{g}%</option>)}</NativeSelect></Field>
                </FieldRow>
                {!isProcess ? (
                  <>
                    <FieldRow className="gap-5">
                      <Field label="Valuation method"><NativeSelect {...register("valuation_method")}>{VALUATION_METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}</NativeSelect></Field>
                      <Field label="Reorder level" error={errors.reorder_level?.message}><Input inputMode="decimal" placeholder="Alert below this qty" {...register("reorder_level")} /></Field>
                    </FieldRow>
                    <FieldRow className="gap-5">
                      <Field label="Opening quantity" error={errors.opening_qty?.message}><Input inputMode="decimal" placeholder="0" {...register("opening_qty")} /></Field>
                      <Field label="Opening rate" error={errors.opening_rate?.message} hint="Values opening stock (also the standard cost)">
                        <Controller control={control} name="opening_rate" render={({ field }) => <DecimalInput prefix="₹" decimals={4} placeholder="0.00" value={field.value} onValueChange={(v) => field.onChange(v ?? "")} />} />
                      </Field>
                    </FieldRow>
                  </>
                ) : null}
              </>
            ) : null}
          </div>
          <button type="submit" hidden aria-hidden tabIndex={-1} />
        </form>
      </DialogContent>
    </Dialog>
  );
}
