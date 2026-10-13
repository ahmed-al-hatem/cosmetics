import { describe, expect, it } from "vitest";
import { usdCentsToTry } from "@/utils/money";

describe("usdCentsToTry", () => {
  it("يقرّب للأعلى دائماً", () => {
    expect(usdCentsToTry(1000, "34.0100")).toBe(341); // 340.1 → 341
    expect(usdCentsToTry(1000, "34.0000")).toBe(340); // رقم صحيح يبقى كما هو
  });

  it("ما بيتأثر بأخطاء float", () => {
    // 0.1 + 0.2 بالـ float = 0.30000000000000004
    expect(usdCentsToTry(30, "10.0000")).toBe(3);
    expect(usdCentsToTry(1999, "34.2150")).toBe(684); // 683.96 → 684
  });

  it("السلة = سعر القطعة × الكمية (التقريب لكل قطعة)", () => {
    const unit = usdCentsToTry(1000, "34.0100"); // 340.1 → 341
    expect(unit * 3).toBe(1023); // وليس ceil(1020.3) = 1021 — هيك بيطابق 3 × سعر صفحة المنتج
  });
});
