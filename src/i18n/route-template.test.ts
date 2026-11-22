import { describe, expect, it } from "vitest";
import { routeTemplate } from "./route-template";

describe("routeTemplate", () => {
  it.each([
    // المتصفح: القالب نفسه
    ["/products/[slug]", "/products/[slug]"],
    ["/[category]", "/[category]"],
    ["/[category]/[subcategory]", "/[category]/[subcategory]"],
    // توليد ISR بالسيرفر: المسار الفعلي، داخلي أو مترجم، مع اللغة أو بدونها، مشفّر أو لا
    ["/products/omega-3", "/products/[slug]"],
    ["/ar/products/omega-3", "/products/[slug]"],
    ["/منتجات/omega-3", "/products/[slug]"],
    ["/%D9%85%D9%86%D8%AA%D8%AC%D8%A7%D8%AA/omega-3", "/products/[slug]"],
    ["/منتجات", "/products"],
    ["/products", "/products"],
    ["/ماركات/la-roche-posay", "/brands/[slug]"],
    ["/صفحات/من-نحن", "/pages/[slug]"],
    ["/سياسة-الخصوصية", "/privacy"],
    ["/عناية-بالبشرة", "/[category]"],
    ["/عناية-بالبشرة/سيروم", "/[category]/[subcategory]"],
    ["/cart", "/cart"],
    ["/order/abc123", "/order/[token]"],
    ["/", "/"],
    ["/ar", "/"],
  ])("%s ← %s", (input, expected) => {
    expect(routeTemplate(input)).toBe(expected);
  });

  it("مسار مش معروف ← null", () => {
    expect(routeTemplate("/a/b/c/d")).toBeNull();
  });
});
