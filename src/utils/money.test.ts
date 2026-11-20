import { describe, expect, it } from "vitest";
import { parseUsdCents, usdCentsToInput, usdCentsToTry } from "@/utils/money";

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

describe("parseUsdCents / usdCentsToInput", () => {
  it("بيقرأ النقطة والفاصلة بدون float", () => {
    expect(parseUsdCents("9.6")).toBe(960);
    expect(parseUsdCents("9,60")).toBe(960);
    expect(parseUsdCents(" 12 ")).toBe(1200);
    expect(parseUsdCents("0.29")).toBe(29); // 0.29 * 100 = 28.999999999999996 بالـ float
    expect(parseUsdCents("1.05")).toBe(105);
  });

  it("بيرفض الغلط", () => {
    for (const bad of ["", "abc", "1.234", "-5", "1e3", "1.", ".5", "1234567"]) {
      expect(parseUsdCents(bad)).toBeNull();
    }
  });

  it("الرجوع للفورم", () => {
    expect(usdCentsToInput(960)).toBe("9.60");
    expect(usdCentsToInput(5)).toBe("0.05");
    expect(parseUsdCents(usdCentsToInput(123456))).toBe(123456);
  });
});
