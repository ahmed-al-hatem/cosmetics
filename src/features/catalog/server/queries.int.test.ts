import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { inArray } from "drizzle-orm";
import { db } from "@/db";
import {
  categories,
  categoryTranslations,
  productImages,
  productTranslations,
  productVariants,
  products,
  stockMovements,
} from "@/db/schema";
import { applyStockMovement } from "@/features/inventory/server/movements";
import { getCurrentRate } from "@/features/settings/server/settings";
import { usdCentsToTry } from "@/utils/money";

// برا Next ما في incremental cache — الدالة نفسها بدون كاش
vi.mock("next/cache", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/cache")>()),
  unstable_cache: <T>(fn: T) => fn,
}));
vi.mock("@/lib/storage", () => ({ publicUrl: (key: string) => `https://cdn.test/${key}` }));

const { findCategory, getCategoryTree, listAllProducts, listCategoryProducts, listProducts } =
  await import("./queries");

const suffix = randomUUID().slice(0, 8);
const categoryIds: number[] = [];
const productIds: number[] = [];
const variantIds: number[] = [];

async function category(name: string, opts: { parentId?: number; isActive?: boolean } = {}) {
  const [row] = await db
    .insert(categories)
    .values({ parentId: opts.parentId ?? null, isActive: opts.isActive ?? true })
    .returning({ id: categories.id });
  await db.insert(categoryTranslations).values({
    categoryId: row.id,
    locale: "ar",
    name: `${name} ${suffix}`,
    slug: `${name}-${suffix}`,
  });
  categoryIds.push(row.id);
  return { id: row.id, slug: `${name}-${suffix}` };
}

async function product(
  categoryId: number,
  name: string,
  variants: { stock: number; priceUsdCents: number; compareAt?: number; isActive?: boolean }[],
  status: "active" | "draft" | "archived" = "active",
) {
  const [row] = await db
    .insert(products)
    .values({ categoryId, status, hasVariants: variants.length > 1 })
    .returning({ id: products.id });
  productIds.push(row.id);
  await db
    .insert(productTranslations)
    .values({ productId: row.id, locale: "ar", name, slug: `${name}-${suffix}` });
  const rows = await db
    .insert(productVariants)
    .values(
      variants.map((v, i) => ({
        productId: row.id,
        isDefault: i === 0,
        priceUsdCents: v.priceUsdCents,
        compareAtPriceUsdCents: v.compareAt ?? null,
        isActive: v.isActive ?? true,
        sortOrder: i,
      })),
    )
    .returning({ id: productVariants.id, sortOrder: productVariants.sortOrder });
  const ids = rows.sort((a, b) => a.sortOrder - b.sortOrder).map((r) => r.id);
  variantIds.push(...ids);
  for (const [i, v] of variants.entries()) {
    if (v.stock > 0) {
      await db.transaction((tx) =>
        applyStockMovement(tx, { variantId: ids[i], type: "restock", onHandDelta: v.stock }),
      );
    }
  }
  return { id: row.id, variantIds: ids };
}

let root: { id: number; slug: string };
let child: { id: number; slug: string };
let inactiveChild: { id: number; slug: string };
let inactiveRoot: { id: number; slug: string };
let childOfInactive: { id: number; slug: string };
let p: Record<
  "sale" | "multi" | "hidden" | "archived" | "noVariant" | "soldOut",
  { id: number; variantIds: number[] }
>;

beforeAll(async () => {
  root = await category("جذر");
  child = await category("فرعي", { parentId: root.id });
  inactiveChild = await category("فرعي-معطل", { parentId: root.id, isActive: false });
  inactiveRoot = await category("جذر-معطل", { isActive: false });
  childOfInactive = await category("ابن-معطل", { parentId: inactiveRoot.id });

  p = {
    sale: await product(root.id, "تخفيض", [{ stock: 5, priceUsdCents: 1000, compareAt: 1200 }]),
    multi: await product(child.id, "أحجام", [
      { stock: 0, priceUsdCents: 2000 },
      { stock: 3, priceUsdCents: 1500 },
    ]),
    hidden: await product(inactiveChild.id, "مخفي", [{ stock: 1, priceUsdCents: 900 }]),
    archived: await product(root.id, "مؤرشف", [{ stock: 1, priceUsdCents: 900 }], "archived"),
    noVariant: await product(root.id, "بلا-متغير", [
      { stock: 1, priceUsdCents: 900, isActive: false },
    ]),
    soldOut: await product(root.id, "نافد", [{ stock: 0, priceUsdCents: 700 }]),
  };
  await db.insert(productImages).values([
    { productId: p.sale.id, storageKey: "b.webp", sortOrder: 1 },
    { productId: p.sale.id, storageKey: "a.webp", sortOrder: 0, alt: { ar: "صورة" } },
  ]);
});

afterAll(async () => {
  if (variantIds.length)
    await db.delete(stockMovements).where(inArray(stockMovements.variantId, variantIds));
  if (productIds.length) await db.delete(products).where(inArray(products.id, productIds));
  // الأبناء قبل الآباء (onDelete: restrict)
  const [roots, children] = [
    [root.id, inactiveRoot.id],
    [child.id, inactiveChild.id, childOfInactive.id],
  ];
  await db.delete(categories).where(inArray(categories.id, children));
  await db.delete(categories).where(inArray(categories.id, roots));
});

describe("getCategoryTree / findCategory", () => {
  it("lists active categories only, children under their parent", async () => {
    const tree = await getCategoryTree("ar");
    const mine = tree.find((c) => c.id === root.id);
    expect(mine?.children.map((c) => c.id)).toEqual([child.id]);
    expect(tree.some((c) => c.id === inactiveRoot.id)).toBe(false);
    // ابن تحت أب معطّل ما بيطلع كجذر ولا بأي مكان
    expect(tree.flatMap((c) => [c.id, ...c.children.map((x) => x.id)])).not.toContain(
      childOfInactive.id,
    );
  });

  it("finds a root and a child under its own parent only", async () => {
    expect((await findCategory("ar", root.slug))?.category.id).toBe(root.id);
    const found = await findCategory("ar", root.slug, child.slug);
    expect(found?.category.id).toBe(child.id);
    expect(found?.parent?.id).toBe(root.id);
  });

  it("returns null for inactive, missing or misplaced categories (→ 404)", async () => {
    expect(await findCategory("ar", inactiveRoot.slug)).toBeNull();
    expect(await findCategory("ar", inactiveRoot.slug, childOfInactive.slug)).toBeNull();
    expect(await findCategory("ar", root.slug, inactiveChild.slug)).toBeNull();
    expect(await findCategory("ar", child.slug)).toBeNull(); // فرعي مش جذر
    expect(await findCategory("ar", `مش-موجود-${suffix}`)).toBeNull();
  });
});

describe("listProducts", () => {
  it("a root page shows its products and its active children's, nothing hidden", async () => {
    const found = await findCategory("ar", root.slug);
    const list = await listCategoryProducts("ar", found!.category);
    expect(list.map((x) => x.id).sort()).toEqual([p.sale.id, p.multi.id, p.soldOut.id].sort());
  });

  it("prices with the current rate, rounding per unit like the cart", async () => {
    const rate = await getCurrentRate();
    const [sale] = await listProducts("ar", [root.id]).then((l) =>
      l.filter((x) => x.id === p.sale.id),
    );
    expect(sale).toMatchObject({
      priceUsdCents: 1000,
      priceTry: usdCentsToTry(1000, rate),
      compareAtTry: usdCentsToTry(1200, rate),
      discountPercent: 17,
      priceFrom: false,
      variantId: p.sale.variantIds[0],
      inStock: true,
      categoryName: `جذر ${suffix}`,
      image: { url: "https://cdn.test/a.webp", alt: "صورة" },
    });
  });

  it("a multi-variant product shows the cheapest price as 'from' and no card variant", async () => {
    const [multi] = await listProducts("ar", [child.id]);
    expect(multi).toMatchObject({
      id: p.multi.id,
      priceUsdCents: 1500,
      priceFrom: true,
      variantId: null,
      inStock: true,
      image: null,
    });
  });

  it("an out-of-stock product stays listed (200 + OutOfStock, not hidden)", async () => {
    const list = await listProducts("ar", [root.id]);
    expect(list.find((x) => x.id === p.soldOut.id)?.inStock).toBe(false);
  });

  it("all products skips archived, variant-less and inactive-category products", async () => {
    const ids = (await listAllProducts("ar")).map((x) => x.id);
    expect(ids).toEqual(expect.arrayContaining([p.sale.id, p.multi.id, p.soldOut.id]));
    for (const gone of [p.archived, p.noVariant, p.hidden]) expect(ids).not.toContain(gone.id);
    expect(await listProducts("ar", [])).toEqual([]);
  });
});
