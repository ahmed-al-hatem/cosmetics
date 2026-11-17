import { describe, expect, it } from "vitest";
import { safeNextPath } from "./safe-redirect";

describe("safeNextPath", () => {
  it.each([
    ["/admin", "/admin"],
    ["/admin/orders?status=new#top", "/admin/orders?status=new#top"],
    ["/tr/admin", "/tr/admin"],
    ["/%D9%85%D9%86%D8%AA%D8%AC%D8%A7%D8%AA", "/%D9%85%D9%86%D8%AA%D8%AC%D8%A7%D8%AA"],
    ["/منتجات", "/%D9%85%D9%86%D8%AA%D8%AC%D8%A7%D8%AA"],
  ])("بيقبل المسار الداخلي %s", (next, expected) => {
    expect(safeNextPath(next)).toBe(expected);
  });

  it.each([
    null,
    undefined,
    "",
    "https://evil.example",
    "http://evil.example/admin",
    "javascript:alert(1)",
    "//evil.example",
    "///evil.example",
    "/\\evil.example",
    "\\\\evil.example",
    "/\tevil.example",
    "/\n/evil.example",
    "admin",
    "/api/auth/sign-out",
    "/api",
    `/${"a".repeat(2048)}`,
  ])("بيرفض %j ← fallback", (next) => {
    expect(safeNextPath(next)).toBe("/");
    expect(safeNextPath(next, "/admin")).toBe("/admin");
  });

  it("/apiary مش /api", () => {
    expect(safeNextPath("/apiary")).toBe("/apiary");
  });

  it("بيطبّع الـ dot segments بدون ما يطلع برا الموقع", () => {
    expect(safeNextPath("/a/../admin")).toBe("/admin");
    expect(safeNextPath("/../../evil.example")).toBe("/evil.example");
  });
});
