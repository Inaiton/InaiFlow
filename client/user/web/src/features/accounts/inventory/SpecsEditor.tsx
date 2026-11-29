"use client";

import { Plus, SlidersHorizontal, Trash2 } from "lucide-react";
import { useState } from "react";
import { Button, Field, FieldRow, Input, NativeSelect } from "@/components/ui";
import { DEFAULT_SPECS, toKey, type FieldDef, type FieldType, type ItemFieldsValue } from "./item-fields";

const CUSTOM = "__custom__";
const isDefault = (key: string) => DEFAULT_SPECS.some((d) => d.key === key);

/**
 * Item/process specs as a list. Starts empty with "Add a spec"; the picker offers ready-made specs
 * (stored flat under their key) or a custom one (typed, defined in `defs`). A default spec counts as added
 * once its key exists in `values`, even while empty.
 */
export function SpecsEditor({ value, onChange }: { value: ItemFieldsValue; onChange: (v: ItemFieldsValue) => void }) {
  const [adding, setAdding] = useState(false);
  const [pick, setPick] = useState("");
  const [label, setLabel] = useState("");
  const [type, setType] = useState<FieldType>("TEXT");

  const rows: (FieldDef & { placeholder?: string })[] = [
    ...DEFAULT_SPECS.filter((d) => d.key in value.values),
    ...value.defs,
  ];
  const available = DEFAULT_SPECS.filter((d) => !(d.key in value.values));
  const customKey = toKey(label);
  const taken = value.defs.some((d) => d.key === customKey) || isDefault(customKey) || customKey in value.values;
  const canAdd = pick === CUSTOM ? Boolean(customKey) && !taken : Boolean(pick);

  const close = () => { setAdding(false); setPick(""); setLabel(""); setType("TEXT"); };
  const add = () => {
    if (!canAdd) return;
    if (pick === CUSTOM) onChange({ values: { ...value.values, [customKey]: "" }, defs: [...value.defs, { key: customKey, label: label.trim(), type }] });
    else onChange({ ...value, values: { ...value.values, [pick]: "" } });
    close();
  };
  const setVal = (k: string, v: string) => onChange({ ...value, values: { ...value.values, [k]: v } });
  const patchDef = (k: string, p: Partial<FieldDef>) => onChange({ ...value, defs: value.defs.map((d) => (d.key === k ? { ...d, ...p } : d)) });
  const remove = (k: string) => {
    const values = { ...value.values };
    delete values[k];
    onChange({ values, defs: value.defs.filter((d) => d.key !== k) });
  };

  const picker = (
    <div className="flex animate-fade-in flex-col gap-3 rounded-xl border border-primary/40 bg-primary-tint/40 p-3.5">
      <FieldRow>
        <Field label="Spec">
          <NativeSelect value={pick} onChange={(e) => setPick(e.target.value)} autoFocus>
            <option value="">Choose a spec…</option>
            {available.length ? <optgroup label="Default specs">{available.map((d) => <option key={d.key} value={d.key}>{d.label}</option>)}</optgroup> : null}
            <optgroup label="Custom"><option value={CUSTOM}>Custom spec…</option></optgroup>
          </NativeSelect>
        </Field>
        {pick === CUSTOM ? (
          <Field label="Type">
            <NativeSelect value={type} onChange={(e) => setType(e.target.value as FieldType)}>
              <option value="TEXT">Text</option><option value="NUMBER">Number</option><option value="DROPDOWN">Dropdown</option>
            </NativeSelect>
          </Field>
        ) : null}
      </FieldRow>
      {pick === CUSTOM ? (
        <Field label="Spec name" error={label && taken ? "You already have a spec with this name" : undefined} hint={customKey ? `Report token: {{item.custom.${customKey}}}` : "e.g. Hardness, Machine ID"}>
          <Input value={label} onChange={(e) => setLabel(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }} />
        </Field>
      ) : null}
      <div className="flex justify-end gap-2">
        <Button type="button" onClick={close}>Cancel</Button>
        <Button type="button" variant="primary" disabled={!canAdd} onClick={add}><Plus /> Add spec</Button>
      </div>
    </div>
  );

  return (
    <div className="flex flex-col gap-3">
      {rows.length === 0 && !adding ? (
        <button type="button" onClick={() => setAdding(true)} className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-line-strong bg-canvas px-4 py-9 text-[13.5px] font-semibold text-fg hover:bg-subtle">
          <span className="grid size-10 place-items-center rounded-full bg-primary text-white"><Plus className="size-5" aria-hidden /></span>
          Add a spec
          <span className="text-xs font-normal text-fg-muted">Material, tolerance, cycle time or anything of your own</span>
        </button>
      ) : null}
      {rows.length > 0 ? (
        <ul className="m-0 flex list-none flex-col gap-2 p-0" aria-label="Specs">
          {rows.map((d) => (
            <li key={d.key} className="flex animate-step-next items-start gap-2 rounded-xl border border-line bg-surface p-3 transition-colors hover:border-line-strong">
              <SlidersHorizontal className="mt-7 size-4 flex-none text-fg-muted" aria-hidden />
              <div className="grid min-w-0 flex-1 gap-2.5 sm:grid-cols-2">
                <Field label={d.label} hint={isDefault(d.key) ? undefined : `Token: {{item.custom.${d.key}}}`}>
                  {d.type === "DROPDOWN" ? (
                    <NativeSelect value={value.values[d.key] ?? ""} onChange={(e) => setVal(d.key, e.target.value)}>
                      <option value="">—</option>
                      {(d.options ?? []).map((o) => <option key={o} value={o}>{o}</option>)}
                    </NativeSelect>
                  ) : (
                    <Input value={value.values[d.key] ?? ""} inputMode={d.type === "NUMBER" ? "decimal" : undefined} suffix={d.unit} placeholder={d.placeholder} onChange={(e) => setVal(d.key, e.target.value)} />
                  )}
                </Field>
                {d.type === "DROPDOWN" ? (
                  <Field label="Options (comma separated)"><Input value={(d.options ?? []).join(", ")} onChange={(e) => patchDef(d.key, { options: e.target.value.split(",").map((s) => s.trim()).filter(Boolean) })} /></Field>
                ) : d.type === "NUMBER" && !isDefault(d.key) ? (
                  <Field label="Unit"><Input value={d.unit ?? ""} onChange={(e) => patchDef(d.key, { unit: e.target.value || undefined })} /></Field>
                ) : null}
              </div>
              <Button type="button" size="icon" variant="ghost" className="mt-6" aria-label={`Remove ${d.label}`} onClick={() => remove(d.key)}><Trash2 /></Button>
            </li>
          ))}
        </ul>
      ) : null}
      {adding ? picker : rows.length > 0 ? (
        <div><Button type="button" onClick={() => setAdding(true)}><Plus /> Add another spec</Button></div>
      ) : null}
    </div>
  );
}
