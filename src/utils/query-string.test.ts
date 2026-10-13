import { describe, expect, it } from "vitest";
import { buildQueryString } from "./query-string";

describe("buildQueryString", () => {
  it("نفس النتيجة مهما كان ترتيب المفاتيح", () => {
    expect(buildQueryString({ sort: "price", page: 2, brand: "x" })).toBe(
      buildQueryString({ brand: "x", page: 2, sort: "price" }),
    );
    expect(buildQueryString({ b: 1, a: 2 })).toBe("?a=2&b=1");
  });

  it("بيشيل القيم الفاضية", () => {
    expect(buildQueryString({ a: "", b: null, c: undefined, d: [] })).toBe("");
    expect(buildQueryString({ a: "", b: 0, c: false })).toBe("?b=0&c=false");
  });

  it("arrays مفاتيح مكررة بدون القيم الفاضية", () => {
    expect(buildQueryString({ brand: ["a", "", "b"] })).toBe("?brand=a&brand=b");
  });

  it("بيرمّز العربي", () => {
    expect(buildQueryString({ q: "كريم مرطب" })).toBe(
      `?q=${new URLSearchParams({ q: "كريم مرطب" }).toString().slice(2)}`,
    );
  });
});
