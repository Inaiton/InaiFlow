import { z } from "zod";
import type { Schemas } from "@/core/api/types";
import { isDecimal } from "@/core/money";
import { readFields, writeFields, type ItemFieldsValue } from "./item-fields";

const dec = z.string().trim().refine((v) => v === "" || isDecimal(v), "Enter a number");

export const VALUATION_METHODS = [
  { value: "WEIGHTED_AVG", label: "Weighted average" },
  { value: "FIFO", label: "FIFO" },
  { value: "LIFO", label: "LIFO" },
  { value: "STANDARD", label: "Standard cost" },
];

/**
 * The one stock item / process form, shared by Accounts › Stock items and Operations › Items & processes
 * (both save the same `StockItemIn`). Specs live in `custom_fields` as flat `key → value` plus `_defs`.
 */
export const itemSchema = z.object({
  target_type: z.enum(["STOCK_ITEM", "STANDALONE_PROCESS"]),
  name: z.string().trim().min(1, "Name is required").max(200),
  sku_code: z.string().trim().max(100),
  stock_group_id: z.string(),
  unit_price: z.string().trim().min(1, "Unit price is required").refine(isDecimal, "Enter a price like 1250 or 1250.50"),
  uom_primary: z.string().min(1, "Choose a unit"),
  uom_alternate: z.string(),
  uom_conversion_factor: dec,
  valuation_method: z.string(),
  hsn_sac_code: z.string().trim().refine((v) => v === "" || /^\d{4,8}$/.test(v), "4–8 digit HSN/SAC"),
  gst_rate: dec,
  opening_qty: dec,
  opening_rate: dec,
  reorder_level: dec,
  custom_fields: z.custom<ItemFieldsValue>(),
  bom: z.array(z.object({ raw_item_id: z.string(), qty_per_unit: dec, scrap_pct: dec })),
  diagram_storage_key: z.string().nullable(),
});

export type ItemForm = z.input<typeof itemSchema>;
export type ItemValues = z.output<typeof itemSchema>;

export const emptyItem = (name = "", target_type: ItemForm["target_type"] = "STOCK_ITEM"): ItemForm => ({
  target_type, name, sku_code: "", stock_group_id: "", unit_price: "", uom_primary: target_type === "STANDALONE_PROCESS" ? "Job" : "Nos", uom_alternate: "",
  uom_conversion_factor: "", valuation_method: "WEIGHTED_AVG", hsn_sac_code: "", gst_rate: "18", opening_qty: "", opening_rate: "", reorder_level: "",
  custom_fields: { values: {}, defs: [] }, bom: [], diagram_storage_key: null,
});

/** Form → StockItemIn. Empty BOM rows are dropped; empty spec values are not stored. */
export function toItemIn(v: ItemValues): Schemas["StockItemIn"] {
  return {
    target_type: v.target_type, name: v.name, sku_code: v.sku_code || null, stock_group_id: v.stock_group_id || null, unit_price: v.unit_price,
    uom_primary: v.uom_primary, uom_alternate: v.uom_alternate || null, uom_conversion_factor: v.uom_alternate && v.uom_conversion_factor ? v.uom_conversion_factor : null,
    valuation_method: v.valuation_method, hsn_sac_code: v.hsn_sac_code || null, gst_rate: v.gst_rate || "0", opening_qty: v.opening_qty || "0",
    opening_rate: v.opening_rate || "0", reorder_level: v.reorder_level || null, custom_fields: writeFields(v.custom_fields),
    bom_components: v.bom.filter((b) => b.raw_item_id && b.qty_per_unit).map((b) => ({ raw_item_id: b.raw_item_id, qty_per_unit: b.qty_per_unit, scrap_pct: b.scrap_pct || "0" })),
    ...(v.diagram_storage_key ? { diagram_storage_key: v.diagram_storage_key } : {}),
  };
}

export function fromItem(i: Schemas["StockItemOut"]): ItemForm {
  return {
    target_type: i.target_type === "STANDALONE_PROCESS" ? "STANDALONE_PROCESS" : "STOCK_ITEM", name: i.name, sku_code: i.sku_code ?? "", stock_group_id: i.stock_group_id ?? "",
    unit_price: i.unit_price === "0" ? "" : i.unit_price, uom_primary: i.uom_primary, uom_alternate: i.uom_alternate ?? "", uom_conversion_factor: i.uom_conversion_factor ?? "",
    valuation_method: i.valuation_method, hsn_sac_code: i.hsn_sac_code ?? "", gst_rate: i.gst_rate,
    opening_qty: i.opening_qty === "0" ? "" : i.opening_qty, opening_rate: i.opening_rate === "0" ? "" : i.opening_rate,
    reorder_level: i.reorder_level ?? "", custom_fields: readFields(i.custom_fields),
    bom: i.bom_components.map((b) => ({ raw_item_id: b.raw_item_id, qty_per_unit: b.qty_per_unit, scrap_pct: b.scrap_pct })), diagram_storage_key: null,
  };
}

/** Which wizard step owns each field — used to jump back to the step a server error points at. */
export const FIELD_STEP: Partial<Record<keyof ItemForm, "basics" | "tax">> = {
  name: "basics", sku_code: "basics", stock_group_id: "basics", unit_price: "basics", uom_primary: "basics", uom_alternate: "basics", uom_conversion_factor: "basics",
  hsn_sac_code: "tax", gst_rate: "tax", valuation_method: "tax", opening_qty: "tax", opening_rate: "tax", reorder_level: "tax",
};
