import { describe, expect, it } from "vitest";
import {
  VARIANT_WIDTHS,
  variantKey,
  variantKeys,
  variantKind,
  variantWidths,
} from "./image-variants";

describe("variantKey", () => {
  it("بيزيد العرض قبل .webp لكل البادئات", () => {
    expect(variantKey("products/42/ab.webp", 480)).toBe("products/42/ab-480.webp");
    expect(variantKey("products/new/ab.webp", 960)).toBe("products/new/ab-960.webp");
    expect(variantKey("categories/ab.webp", 480)).toBe("categories/ab-480.webp");
    expect(variantKey("banners/ab.webp", 1600)).toBe("banners/ab-1600.webp");
  });

  it("بيرمي خطأ لمفتاح مش منتهي بـ .webp", () => {
    expect(() => variantKey("products/42/ab.jpg", 480)).toThrow();
    expect(() => variantKey("products/42/ab", 480)).toThrow();
  });
});

describe("variantKind / variantWidths", () => {
  it("المنتجات والتصنيفات 480/960، والبانرات 960/1600", () => {
    expect(variantWidths("products/42/ab.webp")).toEqual([480, 960]);
    expect(variantWidths("products/new/ab.webp")).toEqual([480, 960]);
    expect(variantWidths("categories/ab.webp")).toEqual([480, 960]);
    expect(variantWidths("banners/ab.webp")).toEqual([960, 1600]);
    expect(VARIANT_WIDTHS.banners).toEqual([960, 1600]);
  });

  it("شعارات الماركات والبادئات المش معروفة ← بلا نسخ", () => {
    expect(variantKind("brands/ab.webp")).toBeNull();
    expect(variantWidths("brands/ab.webp")).toEqual([]);
    expect(variantWidths("receipts/ab.webp")).toEqual([]);
    expect(variantWidths("ab.webp")).toEqual([]);
    expect(variantWidths("productsx/ab.webp")).toEqual([]);
  });
});

describe("variantKeys", () => {
  it("بيرجّع مفاتيح النسخ بالضبط", () => {
    expect(variantKeys("products/42/ab.webp")).toEqual([
      "products/42/ab-480.webp",
      "products/42/ab-960.webp",
    ]);
    expect(variantKeys("banners/ab.webp")).toEqual(["banners/ab-960.webp", "banners/ab-1600.webp"]);
    expect(variantKeys("brands/ab.webp")).toEqual([]);
  });
});
