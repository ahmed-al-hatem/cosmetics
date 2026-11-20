import { describe, expect, it } from "vitest";
import {
  adminProductsHref,
  formatExpiryMonth,
  isOwnImageKey,
  parseAdminProductsQuery,
  parseExpiryMonth,
  productSlugBase,
  uniqueSlug,
} from "./admin";

const UUID = "0f8fad5b-d9cb-469f-a165-70867728950e";

describe("parseAdminProductsQuery / adminProductsHref", () => {
  it("قيم غريبة ← الافتراضي", () => {
    expect(parseAdminProductsQuery({ tab: "x", page: "-1", q: ["  سيروم ", "y"] })).toEqual({
      tab: "all",
      q: "سيروم",
      page: 1,
    });
    expect(parseAdminProductsQuery({ tab: "low", page: "3" })).toEqual({
      tab: "low",
      q: "",
      page: 3,
    });
  });

  it("رابط نظيف بدون الافتراضي", () => {
    expect(adminProductsHref({ tab: "all", q: "", page: 1 })).toEqual({});
    expect(adminProductsHref({ tab: "draft", q: "a", page: 2 })).toEqual({
      tab: "draft",
      q: "a",
      page: "2",
    });
  });
});

describe("isOwnImageKey", () => {
  it("مفتاح المنتج نفسه أو new بس", () => {
    expect(isOwnImageKey(`products/42/${UUID}.webp`, 42)).toBe(true);
    expect(isOwnImageKey(`products/new/${UUID}.webp`, null)).toBe(true);
    expect(isOwnImageKey(`products/new/${UUID}.webp`, 42)).toBe(true);
    expect(isOwnImageKey(`products/43/${UUID}.webp`, 42)).toBe(false);
    expect(isOwnImageKey(`products/42/${UUID}.webp`, null)).toBe(false);
    expect(isOwnImageKey(`receipts/42/${UUID}.webp`, 42)).toBe(false);
    expect(isOwnImageKey(`products/42/../x.webp`, 42)).toBe(false);
  });
});

describe("parseExpiryMonth", () => {
  it("آخر يوم بالشهر", () => {
    expect(parseExpiryMonth("05/2027")).toBe("2027-05-31");
    expect(parseExpiryMonth("2/2028")).toBe("2028-02-29"); // سنة كبيسة
    expect(parseExpiryMonth("2027-04")).toBe("2027-04-30");
    expect(parseExpiryMonth(" 12 / 2026 ")).toBe("2026-12-31");
  });

  it("صيغة غلط ← null", () => {
    for (const bad of ["", "13/2027", "0/2027", "05/27", "2027", "31/05/2027", "abc"]) {
      expect(parseExpiryMonth(bad)).toBeNull();
    }
  });

  it("الرجوع للفورم", () => {
    expect(formatExpiryMonth("2027-05-31")).toBe("05/2027");
  });
});

describe("productSlugBase / uniqueSlug", () => {
  it("slug عربي من الاسم", () => {
    expect(productSlugBase("سيروم فيتامين سي 30 مل")).toBe("سيروم-فيتامين-سي-30-مل");
    expect(productSlugBase("!!!")).toBe("product");
    expect(productSlugBase("أ ".repeat(60)).length).toBeLessThanOrEqual(80);
    expect(productSlugBase("أ ".repeat(60)).endsWith("-")).toBe(false);
  });

  it("أول slug فاضي", () => {
    expect(uniqueSlug("x", new Set())).toBe("x");
    expect(uniqueSlug("x", new Set(["x", "x-2"]))).toBe("x-3");
  });
});
