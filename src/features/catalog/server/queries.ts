import "server-only";
import { and, asc, eq, inArray } from "drizzle-orm";
import { unstable_cache } from "next/cache";
import { db } from "@/db";
import {
  categories,
  categoryTranslations,
  productImages,
  productTranslations,
  productVariants,
  products,
} from "@/db/schema";
import { tags } from "@/config/cache-tags";
import type { Locale } from "@/config/site";
import { getCurrentRate } from "@/features/settings/server/settings";
import { publicUrl } from "@/lib/storage";
import { usdCentsToTry } from "@/utils/money";
import { discountPercent, type ListProduct } from "../listing";

/**
 * قراءات الكتالوج للمتجر. مكاشة بـ tags (`catalog`، ومعها `exchange-rate` للأسعار)، فالصفحات
 * بتضل ● وأي action بيعدّل منتج/تصنيف بيعمل `updateTag(tags.catalog)` + `revalidateLocalePath`.
 * التصنيف أو المنتج غير الفعّال = مش موجود (← 404 بالصفحة).
 */

/**
 * شبكة أمان بس: التحديث الفوري من الـ tags. بدونها، تعديل بالـ DB ما مرّ بـ action
 * (سكربت، استيراد نسي `updateTag`) كان رح يضل مخفي للأبد — نفس `revalidate` الصفحات.
 */
const CATALOG_CACHE_SECONDS = 3600;

export type CategoryNode = {
  id: number;
  parentId: number | null;
  slug: string;
  name: string;
  description: string | null;
  metaTitle: string | null;
  metaDescription: string | null;
  children: CategoryNode[];
};

/**
 * شجرة التصنيفات الفعّالة (مستويين) بترتيب `sortOrder`. تصنيف ابن لأب غير فعّال ما بيطلع،
 * ولا تصنيف بدون ترجمة بهاللغة.
 */
export const getCategoryTree = unstable_cache(
  async (locale: Locale): Promise<CategoryNode[]> => {
    const rows = await db
      .select({
        id: categories.id,
        parentId: categories.parentId,
        slug: categoryTranslations.slug,
        name: categoryTranslations.name,
        description: categoryTranslations.description,
        metaTitle: categoryTranslations.metaTitle,
        metaDescription: categoryTranslations.metaDescription,
      })
      .from(categories)
      .innerJoin(
        categoryTranslations,
        and(
          eq(categoryTranslations.categoryId, categories.id),
          eq(categoryTranslations.locale, locale),
        ),
      )
      .where(eq(categories.isActive, true))
      .orderBy(asc(categories.sortOrder), asc(categories.id));

    const nodes = new Map(rows.map((r) => [r.id, { ...r, children: [] as CategoryNode[] }]));
    const roots: CategoryNode[] = [];
    for (const node of nodes.values()) {
      if (node.parentId === null) roots.push(node);
      else nodes.get(node.parentId)?.children.push(node);
    }
    return roots;
  },
  ["catalog:category-tree"],
  { tags: [tags.catalog], revalidate: CATALOG_CACHE_SECONDS },
);

/** تصنيف مستوى أول بالـ slug تبعه، أو تصنيف ابن تحت أبوه (`/<أب>/<ابن>`). null ← 404 */
export async function findCategory(
  locale: Locale,
  slug: string,
  childSlug?: string,
): Promise<{ category: CategoryNode; parent: CategoryNode | null } | null> {
  const root = (await getCategoryTree(locale)).find((c) => c.slug === slug);
  if (!root) return null;
  if (childSlug === undefined) return { category: root, parent: null };
  const child = root.children.find((c) => c.slug === childSlug);
  return child ? { category: child, parent: root } : null;
}

/**
 * منتجات القائمة: الفعّالة اللي إلها متغير فعّال واحد على الأقل وترجمة بهاللغة، من التصنيفات
 * المعطاة. المستدعي بياخد الـ ids من `getCategoryTree` (فعّالة بس) — `listCategoryProducts` /
 * `listAllProducts`، فمنتج بتصنيف معطّل ما بيطلع بأي قائمة.
 */
export const listProducts = unstable_cache(
  async (locale: Locale, categoryIds: number[]): Promise<ListProduct[]> => {
    if (categoryIds.length === 0) return [];

    const rows = await db
      .select({
        id: products.id,
        createdAt: products.createdAt,
        name: productTranslations.name,
        slug: productTranslations.slug,
        categoryName: categoryTranslations.name,
      })
      .from(products)
      .innerJoin(
        productTranslations,
        and(eq(productTranslations.productId, products.id), eq(productTranslations.locale, locale)),
      )
      .innerJoin(
        categoryTranslations,
        and(
          eq(categoryTranslations.categoryId, products.categoryId),
          eq(categoryTranslations.locale, locale),
        ),
      )
      .where(and(eq(products.status, "active"), inArray(products.categoryId, categoryIds)));
    if (rows.length === 0) return [];

    const ids = rows.map((r) => r.id);
    const [rate, variants, images] = await Promise.all([
      getCurrentRate(),
      db
        .select({
          id: productVariants.id,
          productId: productVariants.productId,
          priceUsdCents: productVariants.priceUsdCents,
          compareAtPriceUsdCents: productVariants.compareAtPriceUsdCents,
          stockOnHand: productVariants.stockOnHand,
          stockReserved: productVariants.stockReserved,
        })
        .from(productVariants)
        .where(and(inArray(productVariants.productId, ids), eq(productVariants.isActive, true)))
        .orderBy(asc(productVariants.sortOrder), asc(productVariants.id)),
      db
        .select({
          productId: productImages.productId,
          storageKey: productImages.storageKey,
          alt: productImages.alt,
        })
        .from(productImages)
        .where(inArray(productImages.productId, ids))
        .orderBy(asc(productImages.sortOrder), asc(productImages.id)),
    ]);

    const variantsByProduct = new Map<number, typeof variants>();
    for (const v of variants) {
      const list = variantsByProduct.get(v.productId);
      if (list) list.push(v);
      else variantsByProduct.set(v.productId, [v]);
    }
    const mainImage = new Map<number, (typeof images)[number]>();
    for (const image of images)
      if (!mainImage.has(image.productId)) mainImage.set(image.productId, image);

    return rows.flatMap((row): ListProduct[] => {
      const own = variantsByProduct.get(row.id);
      if (!own?.length) return [];
      // أرخص متغير (والأول بالترتيب عند التساوي) — سعر الكرت و "من …"
      const cheapest = own.reduce((min, v) => (v.priceUsdCents < min.priceUsdCents ? v : min));
      const image = mainImage.get(row.id);
      return [
        {
          id: row.id,
          slug: row.slug,
          name: row.name,
          categoryName: row.categoryName,
          image: image
            ? { url: publicUrl(image.storageKey), alt: image.alt?.[locale] || row.name }
            : null,
          priceTry: usdCentsToTry(cheapest.priceUsdCents, rate),
          priceUsdCents: cheapest.priceUsdCents,
          compareAtTry:
            cheapest.compareAtPriceUsdCents == null
              ? null
              : usdCentsToTry(cheapest.compareAtPriceUsdCents, rate),
          discountPercent: discountPercent(cheapest.priceUsdCents, cheapest.compareAtPriceUsdCents),
          priceFrom: own.some((v) => v.priceUsdCents !== cheapest.priceUsdCents),
          variantId: own.length === 1 ? own[0].id : null,
          inStock: own.some((v) => v.stockOnHand - v.stockReserved > 0),
          createdAt: row.createdAt.getTime(),
        },
      ];
    });
  },
  ["catalog:list-products"],
  { tags: [tags.catalog, tags.exchangeRate], revalidate: CATALOG_CACHE_SECONDS },
);

/** منتجات صفحة تصنيف: نفسه + أبناؤه (للمستوى الأول) */
export function listCategoryProducts(locale: Locale, category: CategoryNode) {
  return listProducts(locale, [category.id, ...category.children.map((c) => c.id)]);
}

/** كل المنتجات (`/منتجات`): كل التصنيفات الفعّالة بالمستويين */
export async function listAllProducts(locale: Locale) {
  const tree = await getCategoryTree(locale);
  return listProducts(
    locale,
    tree.flatMap((c) => [c.id, ...c.children.map((x) => x.id)]),
  );
}
