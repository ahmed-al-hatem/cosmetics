import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import {
  brands,
  categories,
  categoryTranslations,
  productTranslations,
  productVariants,
  products,
} from "@/db/schema";

// برا Next ما في incremental cache — الدالة نفسها بدون كاش
vi.mock("next/cache", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/cache")>()),
  unstable_cache: <T>(fn: T) => fn,
}));
vi.mock("@/lib/storage", () => ({ publicUrl: (key: string) => `https://cdn.test/${key}` }));

const { reindexSearchText, searchProducts } = await import("./search");
const { getBrand, listBrandProducts, listSitemapBrands } = await import("./queries");

// حروف لاتينية بس: الـ suffix جزء من الأسماء، وكلمة بالسؤال لازم تطلع بـ search_text
const suffix =
  randomUUID()
    .replace(/[^a-f]/g, "")
    .slice(0, 6) || "abcdef";
let categoryId: number;
let brandId: number;
let emptyBrandId: number;
const brandSlug = `la-roche-posay-${suffix}`;
const ids: Record<"moisturizer" | "serum" | "draft" | "other", number> = {} as never;

async function product(
  name: string,
  opts: { brandId?: number; status?: "active" | "draft" } = {},
): Promise<number> {
  const [row] = await db
    .insert(products)
    .values({ categoryId, brandId: opts.brandId ?? null, status: opts.status ?? "active" })
    .returning({ id: products.id });
  await db
    .insert(productTranslations)
    .values({ productId: row.id, locale: "ar", name, slug: `${row.id}-${suffix}` });
  await db
    .insert(productVariants)
    .values({ productId: row.id, isDefault: true, priceUsdCents: 1000 });
  return row.id;
}

beforeAll(async () => {
  const [category] = await db.insert(categories).values({}).returning({ id: categories.id });
  categoryId = category.id;
  await db.insert(categoryTranslations).values({
    categoryId,
    locale: "ar",
    name: `بحث ${suffix}`,
    slug: `بحث-${suffix}`,
  });
  const [brand] = await db
    .insert(brands)
    .values({ name: `La Roche-Posay ${suffix}`, nameAr: "لاروش بوزيه", slug: brandSlug })
    .returning({ id: brands.id });
  brandId = brand.id;
  const [empty] = await db
    .insert(brands)
    .values({ name: `Empty ${suffix}`, slug: `empty-${suffix}` })
    .returning({ id: brands.id });
  emptyBrandId = empty.id;

  ids.moisturizer = await product(`مُرطِّب للبشرة ${suffix}`, { brandId });
  ids.serum = await product(`سيروم فيتامين سي ${suffix}`, { brandId });
  ids.draft = await product(`مُرطِّب مسودة ${suffix}`, { brandId, status: "draft" });
  ids.other = await product(`شامبو للشعر ${suffix}`);

  await reindexSearchText(db, { brandId });
  await reindexSearchText(db, { productIds: [ids.other] });
});

afterAll(async () => {
  const all = Object.values(ids);
  if (all.length) await db.delete(products).where(inArray(products.id, all));
  await db.delete(brands).where(inArray(brands.id, [brandId, emptyBrandId]));
  if (categoryId) await db.delete(categories).where(eq(categories.id, categoryId));
});

describe("reindexSearchText", () => {
  it("stores the normalized name with both brand names", async () => {
    const [row] = await db
      .select({ searchText: productTranslations.searchText })
      .from(productTranslations)
      .where(eq(productTranslations.productId, ids.moisturizer));
    expect(row.searchText).toBe(`مرطب للبشره ${suffix} la roche posay ${suffix} لاروش بوزيه`);
  });

  it("follows a brand rename", async () => {
    await db.update(brands).set({ nameAr: "لا روش" }).where(eq(brands.id, brandId));
    expect(await reindexSearchText(db, { brandId })).toBe(3);
    const [row] = await db
      .select({ searchText: productTranslations.searchText })
      .from(productTranslations)
      .where(eq(productTranslations.productId, ids.serum));
    expect(row.searchText).toContain("لا روش");

    await db.update(brands).set({ nameAr: "لاروش بوزيه" }).where(eq(brands.id, brandId));
    await reindexSearchText(db, { brandId });
  });
});

describe("searchProducts", () => {
  const found = async (q: string) => (await searchProducts("ar", q)).map((p) => p.id);

  it("finds a product whatever the Arabic spelling (diacritics, ة/ه)", async () => {
    const result = await found(`مرطب للبشره ${suffix}`);
    expect(result).toContain(ids.moisturizer);
    expect(result).not.toContain(ids.other);
  });

  it("finds a brand's products by its Arabic name and by its Latin name", async () => {
    for (const q of [
      `لاروش بوزيه ${suffix}`,
      `la roche posay ${suffix}`,
      `LA ROCHE-POSAY ${suffix}`,
    ]) {
      const result = await found(q);
      expect(result, q).toEqual(expect.arrayContaining([ids.moisturizer, ids.serum]));
      expect(result, q).not.toContain(ids.other);
    }
  });

  it("never returns hidden products", async () => {
    expect(await found(`مسودة ${suffix}`)).not.toContain(ids.draft);
  });

  it("ranks the closer match first", async () => {
    const result = await found(`سيروم فيتامين ${suffix}`);
    expect(result[0]).toBe(ids.serum);
  });

  it("returns nothing for an empty query or wildcards", async () => {
    expect(await found("   ")).toEqual([]);
    expect(await found("%%")).toEqual([]);
  });
});

describe("brands", () => {
  it("getBrand by slug, with the Arabic name", async () => {
    expect(await getBrand(brandSlug)).toMatchObject({
      id: brandId,
      name: `La Roche-Posay ${suffix}`,
      nameAr: "لاروش بوزيه",
    });
    expect(await getBrand(`missing-${suffix}`)).toBeNull();
  });

  it("lists the brand's visible products only", async () => {
    const listed = (await listBrandProducts("ar", brandId)).map((p) => p.id).sort();
    expect(listed).toEqual([ids.moisturizer, ids.serum].sort());
    expect(await listBrandProducts("ar", emptyBrandId)).toEqual([]);
  });

  it("sitemap lists brands with visible products only", async () => {
    const slugs = (await listSitemapBrands("ar")).map((b) => b.slug);
    expect(slugs).toContain(brandSlug);
    expect(slugs).not.toContain(`empty-${suffix}`);
  });
});
