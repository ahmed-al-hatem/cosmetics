import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { brands, categories, productImages, settings } from "@/db/schema";
import { cleanup, createCatalog, type Catalog } from "@/test/fixtures";
import { listVariantSourceKeys } from "./variant-fill";

/**
 * مصدر مفاتيح الـ cron (#5) على Neon branch الـ test: SELECT بس.
 * الـ branch ممكن يكون فيه صفوف تانية، فمنتحقق من مفاتيحنا وترتيبها، مش من القائمة كلها.
 */

const id = randomUUID().slice(0, 8);
const keys = {
  banner: `banners/${id}.webp`,
  category: `categories/${id}.webp`,
  productOwn: "", // بيتعبّى بعد ما ينعمل المنتج
  productNew: `products/new/${id}.webp`,
  logo: `brands/${id}.webp`,
};

let catalog: Catalog;
let bareCategoryId: number;
let brandId: number;
let bannerSnapshot: (typeof settings.$inferSelect)[] = [];

beforeAll(async () => {
  catalog = await createCatalog([{ stock: 1 }]);
  keys.productOwn = `products/${catalog.productId}/${id}.webp`;
  bannerSnapshot = await db.select().from(settings).where(eq(settings.key, "home_banner"));
  const [bare] = await db.insert(categories).values({}).returning({ id: categories.id });
  bareCategoryId = bare.id;
  const [brand] = await db
    .insert(brands)
    .values({ name: `Test ${id}`, slug: `test-brand-${id}`, logoKey: keys.logo })
    .returning({ id: brands.id });
  brandId = brand.id;
  const banner = { ...(bannerSnapshot[0]?.value as object), imageKey: keys.banner };
  await Promise.all([
    db
      .update(categories)
      .set({ imageKey: keys.category })
      .where(eq(categories.id, catalog.categoryId)),
    db.insert(productImages).values([
      { productId: catalog.productId, storageKey: keys.productOwn, sortOrder: 0 },
      { productId: catalog.productId, storageKey: keys.productNew, sortOrder: 1 },
    ]),
    db
      .insert(settings)
      .values({ key: "home_banner", value: banner })
      .onConflictDoUpdate({ target: settings.key, set: { value: banner } }),
  ]);
});

afterAll(async () => {
  // رجّع البانر متل ما كان (أو احذفه إذا ما كان موجود)
  await db.delete(settings).where(eq(settings.key, "home_banner"));
  if (bannerSnapshot.length) await db.insert(settings).values(bannerSnapshot);
  await db.delete(brands).where(eq(brands.id, brandId));
  await db.delete(categories).where(eq(categories.id, bareCategoryId));
  await cleanup([catalog]); // cascade: product_images
});

describe("listVariantSourceKeys", () => {
  it("صور المنتجات والتصنيف والبانر، بدون شعار الماركة، والبانر ← التصنيفات ← المنتجات", async () => {
    const list = await listVariantSourceKeys();
    const at = (k: string) => list.indexOf(k);

    for (const k of [keys.banner, keys.category, keys.productOwn, keys.productNew]) {
      expect(list).toContain(k);
    }
    expect(list).not.toContain(keys.logo);
    expect(list.filter((k) => k === keys.productNew)).toHaveLength(1);
    expect(list.every((k) => !k.startsWith("brands/"))).toBe(true);

    expect(at(keys.banner)).toBe(0);
    expect(at(keys.category)).toBeLessThan(at(keys.productOwn));
    expect(at(keys.category)).toBeLessThan(at(keys.productNew));
    // المنتجات مرتبة بالمفتاح
    const products = list.filter((k) => k.startsWith("products/"));
    expect(products).toEqual([...products].sort());
  });
});
