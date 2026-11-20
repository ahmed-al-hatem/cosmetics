import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { and, count, eq, inArray, like } from "drizzle-orm";
import { db } from "@/db";
import {
  brands,
  categories,
  categoryTranslations,
  productTranslations,
  productVariants,
  products,
  stockBatches,
  stockMovements,
  users,
} from "@/db/schema";
import { IMPORT_COLUMNS } from "@/features/catalog/import";
import { readFirstSheet, writeSheet } from "@/lib/spreadsheet";
import { createTestUser } from "@/test/fixtures";

/**
 * استيراد Excel: الجلسة وهمية، والملف حقيقي (exceljs) والكتابة حقيقية على Neon branch الـ test.
 * `applyStockMovement` ملفوف حتى نقدر نفشّل الاستيراد بنصّه ونتأكد إنه ما انكتب شي.
 */
const session = vi.hoisted(() => ({ current: null as unknown }));
const failStock = vi.hoisted(() => ({ afterCalls: null as number | null, calls: 0 }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/cache", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/cache")>()),
  updateTag: vi.fn(),
  unstable_cache: <T>(fn: T) => fn,
}));
vi.mock("@/i18n/revalidate", () => ({
  revalidateLocalePath: vi.fn(),
  revalidateAllPages: vi.fn(),
}));
vi.mock("@/i18n/navigation", () => ({ getPathname: vi.fn(), redirect: vi.fn() }));
vi.mock("next-intl/server", () => ({
  getLocale: vi.fn(),
  getTranslations: async (ns: string) => (key: string) => `${ns}.${key}`,
}));
vi.mock("@/lib/auth", () => ({
  auth: { api: { getSession: async () => session.current } },
}));
vi.mock("@/features/inventory/server/movements", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/features/inventory/server/movements")>();
  return {
    ...real,
    applyStockMovement: (async (...args: Parameters<typeof real.applyStockMovement>) => {
      failStock.calls++;
      if (failStock.afterCalls !== null && failStock.calls > failStock.afterCalls) {
        throw new Error("boom");
      }
      return real.applyStockMovement(...args);
    }) as typeof real.applyStockMovement,
  };
});

const { updateTag } = await import("next/cache");
const { revalidateAllPages } = await import("@/i18n/revalidate");
const { checkProductImportAction, downloadImportTemplateAction, runProductImportAction } =
  await import("./import-actions");

const suffix = randomUUID().slice(0, 8);
const SKU = `IMP${suffix}`;
let admin: string;
let bannedAdmin: string;
let customer: string;
let rootId: number;
let childId: number;
let brandId: number;

async function loginAs(userId: string | null) {
  if (!userId) {
    session.current = null;
    return;
  }
  const [user] = await db.select().from(users).where(eq(users.id, userId));
  session.current = { user, session: { id: "s", userId } };
}

type Row = Partial<Record<(typeof IMPORT_COLUMNS)[number]["key"], string | number>>;

async function xlsx(rows: Row[]): Promise<File> {
  const bytes = await writeSheet({
    sheetName: "products",
    columns: IMPORT_COLUMNS.map((c) => ({ header: c.header })),
    rows: rows.map((r) => IMPORT_COLUMNS.map((c) => r[c.key] ?? null)),
  });
  return new File([bytes], "products.xlsx");
}

const form = (entries: Record<string, string | File>) => {
  const data = new FormData();
  for (const [k, v] of Object.entries(entries)) data.set(k, v);
  return data;
};

async function check(file: File) {
  const result = await checkProductImportAction(form({ file }));
  if (!result.ok) throw new Error(`check: ${result.code}`);
  return result.data;
}

const row = (n: string, overrides: Row = {}): Row => ({
  sku: `${SKU}-${n}`,
  name: `سيروم ${suffix}`,
  category: `بشرة ${suffix}`,
  subcategory: `سيروم ${suffix}`,
  brand: `Brand ${suffix}`,
  price: 18.5,
  ...overrides,
});

async function importedVariants() {
  return db
    .select({
      id: productVariants.id,
      productId: productVariants.productId,
      sku: productVariants.sku,
      onHand: productVariants.stockOnHand,
      price: productVariants.priceUsdCents,
    })
    .from(productVariants)
    .where(like(productVariants.sku, `${SKU}-%`));
}

async function countImportMovements() {
  const variants = await importedVariants();
  if (variants.length === 0) return 0;
  const [{ n }] = await db
    .select({ n: count() })
    .from(stockMovements)
    .where(
      inArray(
        stockMovements.variantId,
        variants.map((v) => v.id),
      ),
    );
  return n;
}

beforeAll(async () => {
  [admin, bannedAdmin, customer] = await Promise.all([
    createTestUser(),
    createTestUser("admin", { banned: true }),
    createTestUser("customer"),
  ]);
  const [root] = await db.insert(categories).values({}).returning({ id: categories.id });
  const [child] = await db
    .insert(categories)
    .values({ parentId: root.id })
    .returning({ id: categories.id });
  rootId = root.id;
  childId = child.id;
  await db.insert(categoryTranslations).values([
    { categoryId: rootId, locale: "ar", name: `بشرة ${suffix}`, slug: `imp-root-${suffix}` },
    { categoryId: childId, locale: "ar", name: `سيروم ${suffix}`, slug: `imp-child-${suffix}` },
  ]);
  const [brand] = await db
    .insert(brands)
    .values({ name: `Brand ${suffix}`, slug: `imp-brand-${suffix}` })
    .returning({ id: brands.id });
  brandId = brand.id;
});

afterAll(async () => {
  const variants = await importedVariants();
  if (variants.length) {
    const ids = variants.map((v) => v.id);
    await db.delete(stockMovements).where(inArray(stockMovements.variantId, ids));
    await db.delete(stockBatches).where(inArray(stockBatches.variantId, ids));
    await db
      .delete(products)
      .where(inArray(products.id, [...new Set(variants.map((v) => v.productId))]));
  }
  await db.delete(categories).where(eq(categories.id, childId));
  await db.delete(categories).where(eq(categories.id, rootId));
  await db.delete(brands).where(eq(brands.id, brandId));
  await db.delete(users).where(inArray(users.id, [admin, bannedAdmin, customer]));
});

beforeEach(async () => {
  vi.mocked(updateTag).mockClear();
  vi.mocked(revalidateAllPages).mockClear();
  failStock.afterCalls = null;
  failStock.calls = 0;
  await loginAs(admin);
});

describe("الصلاحيات", () => {
  it.each([
    ["بدون جلسة", () => null, "UNAUTHORIZED"],
    ["زبون", () => customer, "FORBIDDEN"],
    ["أدمن محظور", () => bannedAdmin, "FORBIDDEN"],
  ])("%s ← مرفوض وما بينكتب شي", async (_label, who, code) => {
    const file = await xlsx([row("deny")]);
    await loginAs(who());
    const results = await Promise.all([
      checkProductImportAction(form({ file })),
      runProductImportAction(form({ file, planHash: "0".repeat(32) })),
      downloadImportTemplateAction(),
    ]);
    for (const r of results) expect(r).toMatchObject({ ok: false, code });
    expect(await importedVariants()).toEqual([]);
  });
});

describe("الملف", () => {
  it("القالب بيرجع ملف xlsx بعناوين الأعمدة", async () => {
    const result = await downloadImportTemplateAction();
    if (!result.ok) throw new Error(result.code);
    const sheet = await readFirstSheet(Buffer.from(result.data.file, "base64"), 10);
    expect(sheet?.rows[0]).toEqual(IMPORT_COLUMNS.map((c) => c.header));
  });

  it("ملف مش xlsx أو ناقصه أعمدة ← خطأ للملف كله", async () => {
    const notXlsx = await checkProductImportAction(form({ file: new File(["a,b\n1,2"], "x.csv") }));
    expect(notXlsx).toMatchObject({ ok: false, code: "IMPORT_FILE_INVALID" });

    const bytes = await writeSheet({
      sheetName: "x",
      columns: [{ header: "اسم المنتج" }],
      rows: [["شي"]],
    });
    const missing = await checkProductImportAction(form({ file: new File([bytes], "x.xlsx") }));
    expect(missing).toMatchObject({
      ok: false,
      code: "IMPORT_MISSING_COLUMNS",
      details: { columns: ["الرمز (SKU)", "التصنيف", "السعر $"] },
    });
  });
});

describe("الاستيراد", () => {
  it("فشل بنص الاستيراد ← ولا منتج انكتب", async () => {
    const file = await xlsx([
      row("r1", { name: `أول ${suffix}`, stock: 5 }),
      row("r2", { name: `تاني ${suffix}`, stock: 5 }),
    ]);
    const checked = await check(file);
    expect(checked.readyRows).toBe(2);

    failStock.afterCalls = 1; // المنتج الأول انكتب، التاني بيفشل
    const result = await runProductImportAction(form({ file, planHash: checked.planHash }));
    expect(result).toMatchObject({ ok: false, code: "UNKNOWN" });
    expect(await importedVariants()).toEqual([]);
    expect(updateTag).not.toHaveBeenCalled();
  });

  it("صف فيه خطأ ← منتجه كله برا، الباقي بينستورد مسودة بمخزونه وحركته باسم الأدمن", async () => {
    const file = await xlsx([
      row("a1", { size: "30 مل", stock: 12, expiry: "05/2027" }),
      row("a2", { size: "50 مل", stock: 0 }),
      row("b1", { name: `زيت ${suffix}`, size: "100 مل" }),
      row("b2", { name: `زيت ${suffix}`, size: "200 مل", price: "عشرة" }),
      row("c1", { name: `كريم ${suffix}`, category: "مش موجود" }),
    ]);
    const checked = await check(file);
    expect(checked).toMatchObject({
      readyRows: 2,
      errorRows: 3,
      summary: { newProducts: 1, updatedProducts: 0, newSizes: 2, updatedSizes: 0 },
    });
    expect(checked.errors.map((e) => [e.row, e.problems.map((p) => p.code)])).toEqual([
      [4, ["group_error"]],
      [5, ["price_invalid"]],
      [6, ["category_not_found"]],
    ]);
    expect(checked.errorFile).not.toBeNull();
    const errorSheet = await readFirstSheet(Buffer.from(checked.errorFile!, "base64"), 10);
    expect(errorSheet?.rows).toHaveLength(4); // العناوين + 3 صفوف
    expect(errorSheet?.rows[0].at(-1)).toBe("admin.import.errorColumn");

    // ما في شي انكتب بالفحص
    expect(await importedVariants()).toEqual([]);

    const result = await runProductImportAction(form({ file, planHash: checked.planHash }));
    expect(result).toMatchObject({ ok: true, data: { readyRows: 2 } });
    expect(updateTag).toHaveBeenCalledWith("catalog");
    expect(revalidateAllPages).not.toHaveBeenCalled(); // مسودات بس

    const variants = await importedVariants();
    expect(variants.map((v) => [v.sku, v.onHand, v.price]).sort()).toEqual([
      [`${SKU}-a1`, 12, 1850],
      [`${SKU}-a2`, 0, 1850],
    ]);
    const [product] = await db
      .select({
        status: products.status,
        hasVariants: products.hasVariants,
        categoryId: products.categoryId,
        brandId: products.brandId,
        searchText: productTranslations.searchText,
      })
      .from(products)
      .innerJoin(productTranslations, eq(productTranslations.productId, products.id))
      .where(eq(products.id, variants[0].productId));
    expect(product).toMatchObject({
      status: "draft",
      hasVariants: true,
      categoryId: childId,
      brandId,
    });
    expect(product.searchText).toContain(suffix);

    const a1 = variants.find((v) => v.sku === `${SKU}-a1`)!;
    const [movement] = await db
      .select()
      .from(stockMovements)
      .where(eq(stockMovements.variantId, a1.id));
    expect(movement).toMatchObject({
      type: "restock",
      onHandDelta: 12,
      onHandAfter: 12,
      createdBy: admin,
    });
    const [batch] = await db.select().from(stockBatches).where(eq(stockBatches.variantId, a1.id));
    expect(batch).toMatchObject({ quantity: 12, expiryDate: "2027-05-31", createdBy: admin });
    expect(movement.batchId).toBe(batch.id);
  });

  it("نفس الملف مرة تانية ← ما في تكرار ولا حركات مخزون، والسعر الجديد بيتعدّل", async () => {
    const before = await importedVariants();
    const movementsBefore = await countImportMovements();

    const file = await xlsx([
      row("a1", { size: "30 مل", stock: 12, expiry: "05/2027", price: 20 }),
      row("a2", { size: "50 مل", stock: 0 }),
    ]);
    const checked = await check(file);
    expect(checked.summary).toEqual({
      newProducts: 0,
      updatedProducts: 1,
      newSizes: 0,
      updatedSizes: 2,
    });
    const result = await runProductImportAction(form({ file, planHash: checked.planHash }));
    expect(result.ok).toBe(true);
    expect(revalidateAllPages).toHaveBeenCalled(); // منتج موجود تعدّل

    const after = await importedVariants();
    expect(after.map((v) => v.id).sort()).toEqual(before.map((v) => v.id).sort());
    expect(after.find((v) => v.sku === `${SKU}-a1`)).toMatchObject({ onHand: 12, price: 2000 });
    expect(await countImportMovements()).toBe(movementsBefore);
  });

  it("المتجر تغيّر بعد الفحص ← IMPORT_CHANGED وما بينكتب شي", async () => {
    const file = await xlsx([row("z1", { name: `جديد ${suffix}` })]);
    const checked = await check(file);
    await db
      .update(categories)
      .set({ isActive: false })
      .where(and(eq(categories.id, childId)));
    try {
      const result = await runProductImportAction(form({ file, planHash: checked.planHash }));
      expect(result).toMatchObject({ ok: false, code: "IMPORT_CHANGED" });
    } finally {
      await db.update(categories).set({ isActive: true }).where(eq(categories.id, childId));
    }
    expect((await importedVariants()).some((v) => v.sku === `${SKU}-z1`)).toBe(false);
  });
});
