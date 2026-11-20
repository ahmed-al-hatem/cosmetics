import { describe, expect, it } from "vitest";
import { inventoryHref, parseInventoryQuery, quantityFitsType } from "./admin";
import { stockAdjustSchema } from "./schemas";

describe("quantityFitsType", () => {
  it.each([
    ["restock", 5, true],
    ["restock", -5, false],
    ["store_sale", -1, true],
    ["store_sale", 1, false],
    ["damaged", -2, true],
    ["expired", 3, false],
    ["count_adjustment", 4, true],
    ["count_adjustment", -4, true],
    ["count_adjustment", 0, false],
    ["restock", 1.5, false],
  ] as const)("%s %d ← %s", (type, qty, ok) => {
    expect(quantityFitsType(type, qty)).toBe(ok);
  });
});

describe("stockAdjustSchema", () => {
  const base = { variantId: 1, type: "restock", quantity: "12", note: "وصول شحنة" } as const;

  it("الكمية نص موقّع ← رقم، والسبب مقصوص", () => {
    expect(stockAdjustSchema.parse({ ...base, note: "  جرد  " })).toEqual({
      ...base,
      quantity: 12,
      note: "جرد",
    });
    expect(stockAdjustSchema.parse({ ...base, type: "damaged", quantity: " −3 " }).quantity).toBe(
      -3,
    );
  });

  it.each([
    [{ quantity: "0" }, "quantity", "invalid_adjust_quantity"],
    [{ quantity: "abc" }, "quantity", "invalid_adjust_quantity"],
    [{ quantity: "100001" }, "quantity", "invalid_adjust_quantity"],
    [{ quantity: "-3" }, "quantity", "invalid_adjust_sign_in"],
    [{ type: "store_sale", quantity: "3" }, "quantity", "invalid_adjust_sign_out"],
    [{ note: "ok" }, "note", "invalid_adjust_note"],
  ])("%o ← %s: %s", (overrides, path, message) => {
    const r = stockAdjustSchema.safeParse({ ...base, ...overrides });
    expect(r.success).toBe(false);
    expect(r.error?.issues).toContainEqual(expect.objectContaining({ path: [path], message }));
  });

  it("نوع حركة طلب (حجز) ما بينعمل يدوياً", () => {
    expect(stockAdjustSchema.safeParse({ ...base, type: "order_reserved" }).success).toBe(false);
  });
});

describe("parseInventoryQuery / inventoryHref", () => {
  it("قيم غريبة ← الافتراضي", () => {
    expect(parseInventoryQuery({ page: "-2", variant: "x" })).toEqual({ page: 1, variant: null });
    expect(parseInventoryQuery({ page: ["3", "4"], variant: "17" })).toEqual({
      page: 3,
      variant: 17,
    });
  });

  it("بدون الافتراضي بالرابط", () => {
    expect(inventoryHref({ page: 1, variant: null })).toEqual({});
    expect(inventoryHref({ page: 2, variant: 17 })).toEqual({ page: "2", variant: "17" });
  });
});
