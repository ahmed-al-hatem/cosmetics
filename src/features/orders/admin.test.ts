import { describe, expect, it } from "vitest";
import {
  adminOrderTab,
  adminOrdersHref,
  parseAdminOrderSearch,
  parseAdminOrdersQuery,
} from "./admin";

describe("parseAdminOrdersQuery", () => {
  it("الافتراضي بدون params", () => {
    expect(parseAdminOrdersQuery({})).toEqual({ tab: "all", q: "", pay: "all", page: 1 });
  });

  it("قيم صالحة", () => {
    expect(
      parseAdminOrdersQuery({ tab: "review", q: "  أحمد ", pay: "whatsapp", page: "3" }),
    ).toEqual({ tab: "review", q: "أحمد", pay: "whatsapp", page: 3 });
  });

  it("قيم غريبة ← الافتراضي", () => {
    expect(parseAdminOrdersQuery({ tab: "x", pay: "cash", page: "-2" })).toEqual({
      tab: "all",
      q: "",
      pay: "all",
      page: 1,
    });
    expect(parseAdminOrdersQuery({ page: "1.5" }).page).toBe(1);
    expect(parseAdminOrdersQuery({ tab: ["shipped", "new"] }).tab).toBe("shipped");
  });

  it("البحث مقصوص على 100 حرف", () => {
    expect(parseAdminOrdersQuery({ q: "a".repeat(300) }).q).toHaveLength(100);
  });
});

describe("adminOrdersHref", () => {
  it("بيشيل القيم الافتراضية", () => {
    expect(adminOrdersHref({ tab: "all", q: "", pay: "all", page: 1 })).toEqual({});
    expect(adminOrdersHref({ tab: "new", q: "x", pay: "cod", page: 2 })).toEqual({
      tab: "new",
      q: "x",
      pay: "cod",
      page: "2",
    });
  });
});

describe("parseAdminOrderSearch", () => {
  it("رقم طلب", () => {
    expect(parseAdminOrderSearch("SK-10482")).toEqual({
      kind: "number",
      orderNumber: 10482,
      text: "SK-10482",
      digits: "",
    });
    expect(parseAdminOrderSearch("#10482")).toMatchObject({ kind: "number", orderNumber: 10482 });
  });

  it("هاتف ← أرقام بس", () => {
    expect(parseAdminOrderSearch("+90 532 123 45 67")).toEqual({
      kind: "text",
      text: "+90 532 123 45 67",
      digits: "905321234567",
    });
  });

  it("اسم ← بدون أرقام", () => {
    expect(parseAdminOrderSearch("ريم")).toEqual({ kind: "text", text: "ريم", digits: "" });
    expect(parseAdminOrderSearch("ريم 532")).toEqual({ kind: "text", text: "ريم 532", digits: "" });
    expect(parseAdminOrderSearch("  ")).toEqual({ kind: "none" });
  });
});

describe("adminOrderTab", () => {
  it("بانتظار الدفع: إشعار مرفوع ← review، غير هيك ← awaiting", () => {
    expect(adminOrderTab({ status: "awaiting_payment", paymentStatus: "submitted" })).toBe(
      "review",
    );
    expect(adminOrderTab({ status: "awaiting_payment", paymentStatus: "rejected" })).toBe(
      "awaiting",
    );
    expect(adminOrderTab({ status: "shipped", paymentStatus: "verified" })).toBe("shipped");
  });
});
