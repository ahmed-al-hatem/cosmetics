import { describe, expect, it } from "vitest";
import { dueSoonWindow, lowStockCrossings } from "./low-stock";

const line = (over: Partial<Parameters<typeof lowStockCrossings>[0][number]> = {}) => ({
  variantId: 1,
  name: "سيروم",
  label: "30 مل",
  sku: "SR-30",
  stockOnHand: 10,
  stockReserved: 4,
  lowStockThreshold: null,
  quantity: 2,
  ...over,
});

describe("lowStockCrossings", () => {
  it("المتاح نزل من فوق الحد لعنده أو تحته ← تنبيه بالمتاح الجديد", () => {
    // متاح 6 → 3، الحد الافتراضي 3
    expect(lowStockCrossings([line({ quantity: 3 })], 3)).toEqual([
      { variantId: 1, name: "سيروم", label: "30 مل", sku: "SR-30", available: 3 },
    ]);
  });

  it("كان أصلاً تحت الحد أو بقي فوقه ← ما في تنبيه (مرة وحدة لكل نزول)", () => {
    expect(lowStockCrossings([line({ quantity: 2 })], 3)).toEqual([]); // 6 → 4
    expect(lowStockCrossings([line({ stockReserved: 8, quantity: 1 })], 3)).toEqual([]); // 2 → 1
  });

  it("حد الحجم بيغلب الافتراضي، والنفاد كمان بينبّه", () => {
    expect(lowStockCrossings([line({ lowStockThreshold: 5, quantity: 1 })], 3)).toHaveLength(1); // 6 → 5
    expect(lowStockCrossings([line({ quantity: 6 })], 3)[0]?.available).toBe(0);
  });

  it("حد 0 ← بينبّه بس لما ينفد", () => {
    expect(lowStockCrossings([line({ lowStockThreshold: 0, quantity: 5 })], 3)).toEqual([]);
    expect(lowStockCrossings([line({ lowStockThreshold: 0, quantity: 6 })], 3)).toHaveLength(1);
  });
});

describe("dueSoonWindow", () => {
  it("نافذة بطول فاصل الـ cron، بتنتهي بعد مدة التنبيه بالضبط", () => {
    const now = new Date("2026-11-24T12:00:00Z");
    const { from, to } = dueSoonWindow(now);
    expect(to.toISOString()).toBe("2026-11-24T18:00:00.000Z"); // + 6 ساعات
    expect(from.toISOString()).toBe("2026-11-24T17:45:00.000Z"); // − 15 دقيقة
  });
});
