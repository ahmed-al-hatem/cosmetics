import { describe, expect, it } from "vitest";
import { brandFormSchema, categoryFormSchema } from "./schemas";

const category = (overrides: Record<string, unknown> = {}) => ({
  name: "عناية بالبشرة",
  slug: "",
  parentId: null,
  description: "",
  metaTitle: "",
  metaDescription: "",
  ...overrides,
});

const issues = (r: {
  success: boolean;
  error?: { issues: { path: PropertyKey[]; message: string }[] };
}) => r.error?.issues.map((i) => [i.path.join("."), i.message]);

describe("categoryFormSchema", () => {
  it("الرابط الفاضي بيتولّد من الاسم", () => {
    const r = categoryFormSchema.parse(category());
    expect(r.slug).toBe("عناية-بالبشرة");
    expect(r.description).toBeNull();
  });

  it("الرابط المكتوب بيتطبّع (مسافات ← شرطات)", () => {
    expect(categoryFormSchema.parse(category({ slug: " Sun Care " })).slug).toBe("sun-care");
  });

  it.each(["cart", "منتجات", "admin", "ماركات", "ar", "سياسة-الخصوصية"])(
    "رابط محجوز «%s» بيترفض",
    (slug) => {
      const r = categoryFormSchema.safeParse(category({ slug }));
      expect(r.success).toBe(false);
      expect(issues(r)).toEqual([["slug", "invalid_slug_reserved"]]);
    },
  );

  it("اسم محجوز بدون رابط بيترفض كمان (الرابط من الاسم)", () => {
    const r = categoryFormSchema.safeParse(category({ name: "Cart" }));
    expect(issues(r)).toEqual([["slug", "invalid_slug_reserved"]]);
  });

  it("رابط من رموز بس ← invalid_slug", () => {
    const r = categoryFormSchema.safeParse(category({ slug: "!!!" }));
    expect(issues(r)).toEqual([["slug", "invalid_slug"]]);
  });

  it("الاسم إجباري", () => {
    const r = categoryFormSchema.safeParse(category({ name: " " }));
    expect(issues(r)?.[0]).toEqual(["name", "invalid_category_name"]);
  });
});

describe("brandFormSchema", () => {
  it("الرابط لاتيني من الاسم، والاسم العربي الفاضي null", () => {
    const r = brandFormSchema.parse({ name: "La Roche-Posay", nameAr: "", slug: "" });
    expect(r).toMatchObject({ slug: "la-roche-posay", nameAr: null });
  });

  it("الماركة تحت /ماركات/ فما في روابط محجوزة", () => {
    expect(brandFormSchema.parse({ name: "Cart", nameAr: "", slug: "" }).slug).toBe("cart");
  });
});
