import { describe, expect, it } from "vitest";
import {
  IMPORT_COLUMNS,
  buildImportPlan,
  isBlankRow,
  matchImportHeaders,
  parseImportRow,
  type ImportCell,
  type ImportLookups,
} from "./import";

const header = IMPORT_COLUMNS.map((c) => c.header);
const { columns } = matchImportHeaders(header);

type Values = Partial<Record<(typeof IMPORT_COLUMNS)[number]["key"], ImportCell>>;

function row(n: number, values: Values) {
  const base: Values = {
    sku: `SKU-${n}`,
    name: "سيروم فيتامين سي",
    category: "عناية بالبشرة",
    subcategory: "سيروم",
    price: 18.5,
  };
  const all = { ...base, ...values };
  return parseImportRow(
    n,
    IMPORT_COLUMNS.map((c) => all[c.key] ?? null),
    columns,
  );
}

const lookups: ImportLookups = {
  categories: [
    { id: 1, parentId: null, name: "عناية بالبشرة" },
    { id: 2, parentId: 1, name: "سيروم" },
    { id: 3, parentId: null, name: "مكملات" },
  ],
  brands: [{ id: 7, name: "La Roche-Posay", nameAr: "لاروش بوزيه" }],
  variants: [],
};

const codes = (plan: ReturnType<typeof buildImportPlan>, r: number) =>
  plan.errors.find((e) => e.row === r)?.problems.map((p) => p.code) ?? [];

describe("matchImportHeaders", () => {
  it("matches the template headers and aliases in any order", () => {
    const m = matchImportHeaders(["السعر", "SKU", "اسم المنتج", " التصنيف "]);
    expect(m.columns).toMatchObject({ price: 0, sku: 1, name: 2, category: 3 });
    expect(m.missing).toEqual([]);
  });

  it("lists the missing required columns", () => {
    expect(matchImportHeaders(["اسم المنتج"]).missing).toEqual(["sku", "category", "price"]);
  });
});

describe("parseImportRow", () => {
  it("reads prices without float math and dates as MM/YYYY", () => {
    const r = row(2, {
      price: 9.99,
      compareAt: "$12",
      stock: 4,
      expiry: new Date(Date.UTC(2027, 4, 1)),
    });
    expect(r).toMatchObject({ price: 999, compareAt: 1200, stock: 4, expiry: "2027-05-31" });
    expect(r.problems).toEqual([]);
  });

  it("reports cell problems", () => {
    const r = row(3, { sku: "A B", price: "عشرة", stock: "عشرة", expiry: "13/2027" });
    expect(r.problems.map((p) => p.code)).toEqual([
      "sku_invalid",
      "price_invalid",
      "stock_invalid",
      "expiry_invalid",
    ]);
  });

  it("needs the compare price above the price", () => {
    expect(row(2, { price: 10, compareAt: 10 }).problems[0].code).toBe("compare_not_higher");
  });

  it("treats a row of empty cells as blank", () => {
    expect(isBlankRow([null, " ", null])).toBe(true);
  });
});

describe("buildImportPlan", () => {
  it("plans a new product with one default size", () => {
    const plan = buildImportPlan([row(2, { stock: 3, brand: "لاروش بوزيه" })], lookups);
    expect(plan.errors).toEqual([]);
    expect(plan.products).toEqual([
      expect.objectContaining({
        productId: null,
        categoryId: 2,
        brandId: 7,
        hasVariants: false,
        variants: [
          expect.objectContaining({ variantId: null, label: null, stock: 3, price: 1850 }),
        ],
      }),
    ]);
    expect(plan.summary).toEqual({
      newProducts: 1,
      updatedProducts: 0,
      newSizes: 1,
      updatedSizes: 0,
    });
  });

  it("groups rows with the same name into one product with sizes", () => {
    const plan = buildImportPlan(
      [row(2, { size: "30 مل" }), row(3, { size: "50 مل", name: "سيروم فيتامين  سي" })],
      lookups,
    );
    expect(plan.products).toHaveLength(1);
    expect(plan.products[0].hasVariants).toBe(true);
    expect(plan.readyRows).toBe(2);
  });

  it("matches an existing SKU to its size — no duplicates on a second import", () => {
    const plan = buildImportPlan([row(2, { sku: "sku-2", stock: 50, expiry: "05/2027" })], {
      ...lookups,
      variants: [{ id: 40, productId: 9, sku: "SKU-2", label: null, isActive: true }],
    });
    expect(plan.products[0]).toMatchObject({
      productId: 9,
      variants: [{ variantId: 40, stock: 0, expiry: null }],
    });
    expect(plan.summary).toEqual({
      newProducts: 0,
      updatedProducts: 1,
      newSizes: 0,
      updatedSizes: 1,
    });
  });

  it("adds a new size to an existing product by name and needs every size named", () => {
    const store: ImportLookups = {
      ...lookups,
      variants: [{ id: 40, productId: 9, sku: "OLD", label: null, isActive: true }],
    };
    const missing = buildImportPlan([row(2, { sku: "NEW", size: "50 مل" })], store);
    // SKU جديد بدون صف للحجم القديم ← ما منعرف شو اسم الحجم القديم
    expect(missing.products).toHaveLength(1);
    expect(missing.products[0].productId).toBeNull();

    const plan = buildImportPlan(
      [row(2, { sku: "OLD", size: "30 مل" }), row(3, { sku: "NEW", size: "50 مل" })],
      store,
    );
    expect(plan.errors).toEqual([]);
    expect(plan.products[0]).toMatchObject({
      productId: 9,
      hasVariants: true,
      variants: [{ variantId: 40 }, { variantId: null }],
    });
  });

  it("refuses a new size when the store's size has no name", () => {
    const plan = buildImportPlan(
      [row(2, { sku: "OLD", size: "" }), row(3, { sku: "NEW", size: "50 مل" })],
      { ...lookups, variants: [{ id: 40, productId: 9, sku: "OLD", label: null, isActive: true }] },
    );
    expect(codes(plan, 2)).toEqual(["size_required"]);
    expect(codes(plan, 3)).toEqual(["group_error"]);
    expect(plan.products).toEqual([]);
  });

  it("drops the whole product when one of its rows is bad", () => {
    const plan = buildImportPlan(
      [
        row(2, { size: "30 مل" }),
        row(3, { size: "50 مل", price: null }),
        row(4, { sku: "X-1", name: "زيت أرغان", category: "مكملات", subcategory: "" }),
      ],
      lookups,
    );
    expect(codes(plan, 3)).toEqual(["price_missing"]);
    expect(codes(plan, 2)).toEqual(["group_error"]);
    expect(plan.products.map((p) => p.name)).toEqual(["زيت أرغان"]);
    expect(plan.readyRows).toBe(1);
  });

  it("checks categories, sub-categories and brands by name", () => {
    const plan = buildImportPlan(
      [
        row(2, { category: "زيوت" }),
        row(3, { sku: "B", name: "منتج ب", subcategory: "" }),
        row(4, { sku: "C", name: "منتج ج", subcategory: "كريم" }),
        row(5, { sku: "D", name: "منتج د", category: "مكملات", subcategory: "x" }),
        row(6, { sku: "E", name: "منتج ه", brand: "Nope" }),
      ],
      lookups,
    );
    expect(codes(plan, 2)).toEqual(["category_not_found"]);
    expect(codes(plan, 3)).toEqual(["subcategory_required"]);
    expect(codes(plan, 4)).toEqual(["subcategory_not_found"]);
    expect(codes(plan, 5)).toEqual(["subcategory_not_found"]);
    expect(codes(plan, 6)).toEqual(["brand_not_found"]);
  });

  it("reports a SKU repeated in the file and sizes repeated in a product", () => {
    const plan = buildImportPlan(
      [row(2, { sku: "A", size: "30 مل" }), row(3, { sku: "a", size: "30 مل" })],
      lookups,
    );
    expect(codes(plan, 2)).toContain("sku_duplicate");
    expect(codes(plan, 3)).toEqual(expect.arrayContaining(["sku_duplicate", "size_duplicate"]));
  });

  it("needs stock for an expiry date on a new size, and the same category in a product", () => {
    const plan = buildImportPlan(
      [
        row(2, { size: "30 مل", expiry: "05/2027" }),
        row(3, { size: "50 مل", category: "مكملات", subcategory: "" }),
      ],
      lookups,
    );
    expect(codes(plan, 2)).toEqual(["expiry_needs_stock"]);
    expect(codes(plan, 3)).toEqual(["group_mismatch"]);
  });
});
