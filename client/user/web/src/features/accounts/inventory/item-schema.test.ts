import { describe, expect, it } from "vitest";
import { readFields } from "./item-fields";
import { emptyItem, itemSchema, toItemIn } from "./item-schema";

describe("stock item schema", () => {
  it("maps custom fields and BOM", () => {
    const v = itemSchema.parse({
      ...emptyItem("Flange 80NB"), hsn_sac_code: "7307", opening_qty: "10", opening_rate: "1443", unit_price: "1850",
      custom_fields: { values: { "Material Grade": "SS304", tolerance: " " }, defs: [] },
      bom: [{ raw_item_id: "rm", qty_per_unit: "2.5", scrap_pct: "" }, { raw_item_id: "", qty_per_unit: "1", scrap_pct: "" }],
    });
    const body = toItemIn(v);
    expect(body.custom_fields).toEqual({ "Material Grade": "SS304" });
    expect(body.unit_price).toBe("1850");
    expect(body.bom_components).toEqual([{ raw_item_id: "rm", qty_per_unit: "2.5", scrap_pct: "0" }]);
    expect(body.uom_conversion_factor).toBeNull();
    expect(body.opening_qty).toBe("10");
  });
  it("requires a unit price", () => {
    expect(itemSchema.safeParse(emptyItem("x")).success).toBe(false);
    expect(itemSchema.safeParse({ ...emptyItem("x"), unit_price: "12.5" }).success).toBe(true);
  });
  it("shows old free-form custom fields as specs", () => {
    const f = readFields({ "Material Grade": "SS304", tolerance: "±0.02" });
    expect(f.defs).toEqual([{ key: "Material Grade", label: "Material Grade", type: "TEXT" }]);
    expect(f.values.tolerance).toBe("±0.02");
  });
  it("validates HSN", () => {
    expect(itemSchema.safeParse({ ...emptyItem("x"), unit_price: "1", hsn_sac_code: "12" }).success).toBe(false);
  });
});
