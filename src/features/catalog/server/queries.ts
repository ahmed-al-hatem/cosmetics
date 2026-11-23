import "server-only";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { unstable_cache } from "next/cache";
import { db } from "@/db";
import {
  brands,
  categories,
  categoryTranslations,
  productRelations,
  productImages,
  productTranslations,
  productVariants,
  products,
} from "@/db/schema";
import { tags } from "@/config/cache-tags";
import type { Locale } from "@/config/site";
import { getCurrentRate, getSettings } from "@/features/settings/server/settings";
import { publicUrl } from "@/lib/storage";
import { usdCentsToTry } from "@/utils/money";
import { discountPercent, type ListProduct } from "../listing";
import { stockLevel, type ProductDetail } from "../product";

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
  /** صورة التصنيف (R2 العام) — مربعات الرئيسية. null ← أيقونة */
  imageUrl: string | null;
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
        imageKey: categories.imageKey,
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

    const nodes = new Map(
      rows.map(({ imageKey, ...r }) => [
        r.id,
        { ...r, imageUrl: imageKey ? publicUrl(imageKey) : null, children: [] as CategoryNode[] },
      ]),
    );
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
  async (
    locale: Locale,
    categoryIds: number[],
    /** تقييد بمنتجات محددة (المنتجات ذات الصلة) — بترتيب الإرجاع نفسه مش مضمون */
    productIds?: number[],
  ): Promise<ListProduct[]> => {
    if (categoryIds.length === 0 || productIds?.length === 0) return [];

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
      .where(
        and(
          eq(products.status, "active"),
          inArray(products.categoryId, categoryIds),
          productIds ? inArray(products.id, productIds) : undefined,
        ),
      );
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
          compareAtUsdCents: cheapest.compareAtPriceUsdCents ?? null,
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
  return listProducts(locale, await activeCategoryIds(locale));
}

/** كل التصنيفات الفعّالة بالمستويين */
async function activeCategoryIds(locale: Locale): Promise<number[]> {
  const tree = await getCategoryTree(locale);
  return tree.flatMap((c) => [c.id, ...c.children.map((x) => x.id)]);
}

/**
 * منتج لصفحته بالـ slug تبعه. null ← 404: مش موجود بهاللغة، مش `active`، تصنيفه غير فعّال
 * (نفس القوائم: ما بيطلع بأي مكان)، أو ما إله متغير فعّال. غير متوفر ≠ null (الصفحة 200).
 * الـ tags: `catalog` (المنتج)، `exchange-rate` (الأسعار)، `settings` (حد "كمية محدودة").
 */
export const getProduct = unstable_cache(
  async (locale: Locale, slug: string): Promise<ProductDetail | null> => {
    const [row] = await db
      .select({
        id: products.id,
        categoryId: products.categoryId,
        updatedAt: products.updatedAt,
        slug: productTranslations.slug,
        name: productTranslations.name,
        description: productTranslations.description,
        usage: productTranslations.usage,
        ingredients: productTranslations.ingredients,
        warnings: productTranslations.warnings,
        metaTitle: productTranslations.metaTitle,
        metaDescription: productTranslations.metaDescription,
        brand: brands.name,
        brandSlug: brands.slug,
      })
      .from(products)
      .innerJoin(
        productTranslations,
        and(eq(productTranslations.productId, products.id), eq(productTranslations.locale, locale)),
      )
      .leftJoin(brands, eq(brands.id, products.brandId))
      .where(and(eq(productTranslations.slug, slug), eq(products.status, "active")))
      .limit(1);
    if (!row) return null;

    const tree = await getCategoryTree(locale);
    let category: CategoryNode | undefined;
    let parent: CategoryNode | null = null;
    for (const root of tree) {
      if (root.id === row.categoryId) category = root;
      const child = root.children.find((c) => c.id === row.categoryId);
      if (child) [category, parent] = [child, root];
      if (category) break;
    }
    if (!category) return null;

    const [rate, settings, variants, images] = await Promise.all([
      getCurrentRate(),
      getSettings(),
      db
        .select({
          id: productVariants.id,
          optionLabel: productVariants.optionLabel,
          sku: productVariants.sku,
          priceUsdCents: productVariants.priceUsdCents,
          compareAtPriceUsdCents: productVariants.compareAtPriceUsdCents,
          stockOnHand: productVariants.stockOnHand,
          stockReserved: productVariants.stockReserved,
          lowStockThreshold: productVariants.lowStockThreshold,
        })
        .from(productVariants)
        .where(and(eq(productVariants.productId, row.id), eq(productVariants.isActive, true)))
        .orderBy(asc(productVariants.sortOrder), asc(productVariants.id)),
      db
        .select({
          storageKey: productImages.storageKey,
          alt: productImages.alt,
          width: productImages.width,
          height: productImages.height,
          variantId: productImages.variantId,
        })
        .from(productImages)
        .where(eq(productImages.productId, row.id))
        .orderBy(asc(productImages.sortOrder), asc(productImages.id)),
    ]);
    if (variants.length === 0) return null;

    const ref = (c: CategoryNode) => ({ id: c.id, slug: c.slug, name: c.name });
    return {
      id: row.id,
      slug: row.slug,
      name: row.name,
      description: row.description?.trim() || null,
      usage: row.usage?.trim() || null,
      ingredients: row.ingredients?.trim() || null,
      warnings: row.warnings?.trim() || null,
      metaTitle: row.metaTitle?.trim() || null,
      metaDescription: row.metaDescription?.trim() || null,
      brand: row.brand,
      brandSlug: row.brandSlug,
      category: ref(category),
      parentCategory: parent && ref(parent),
      images: images.map((image) => ({
        url: publicUrl(image.storageKey),
        alt: image.alt?.[locale] || row.name,
        width: image.width,
        height: image.height,
        variantId: image.variantId,
      })),
      variants: variants.map((v) => {
        const available = Math.max(0, v.stockOnHand - v.stockReserved);
        return {
          id: v.id,
          label: v.optionLabel?.[locale] || v.optionLabel?.ar || null,
          sku: v.sku,
          priceTry: usdCentsToTry(v.priceUsdCents, rate),
          priceUsdCents: v.priceUsdCents,
          compareAtUsdCents: v.compareAtPriceUsdCents ?? null,
          compareAtTry:
            v.compareAtPriceUsdCents == null ? null : usdCentsToTry(v.compareAtPriceUsdCents, rate),
          discountPercent: discountPercent(v.priceUsdCents, v.compareAtPriceUsdCents),
          available,
          stock: stockLevel(
            available,
            v.lowStockThreshold ?? settings.inventory.defaultLowStockThreshold,
          ),
        };
      }),
      updatedAt: row.updatedAt.getTime(),
    };
  },
  ["catalog:product"],
  {
    tags: [tags.catalog, tags.exchangeRate, tags.settings],
    revalidate: CATALOG_CACHE_SECONDS,
  },
);

/** slugs المنتجات الفعّالة (generateStaticParams) */
export const listProductSlugs = unstable_cache(
  async (locale: Locale): Promise<string[]> => {
    const rows = await db
      .select({ slug: productTranslations.slug })
      .from(products)
      .innerJoin(
        productTranslations,
        and(eq(productTranslations.productId, products.id), eq(productTranslations.locale, locale)),
      )
      .where(
        and(
          eq(products.status, "active"),
          inArray(products.categoryId, await activeCategoryIds(locale)),
        ),
      );
    return rows.map((r) => r.slug);
  },
  ["catalog:product-slugs"],
  { tags: [tags.catalog], revalidate: CATALOG_CACHE_SECONDS },
);

export const RELATED_LIMIT = 4;

/**
 * "منتجات مشابهة": المربوطة من الأدمن أولاً (`product_relations`، بترتيبها)، وبعدين من نفس
 * التصنيف (الأب إذا موجود، فبتشمل الإخوة) — المتوفر أولاً ثم الأحدث.
 */
export async function listRelatedProducts(
  locale: Locale,
  product: Pick<ProductDetail, "id" | "category" | "parentCategory">,
): Promise<ListProduct[]> {
  const [categoryIds, relations] = await Promise.all([
    activeCategoryIds(locale),
    getRelatedIds(product.id),
  ]);
  const linked = await listProducts(locale, categoryIds, relations);
  const order = new Map(relations.map((id, i) => [id, i]));
  const picked = linked.sort((a, b) => order.get(a.id)! - order.get(b.id)!).slice(0, RELATED_LIMIT);
  if (picked.length >= RELATED_LIMIT) return picked;

  const tree = await getCategoryTree(locale);
  const home = tree.find((c) => c.id === (product.parentCategory ?? product.category).id);
  if (!home) return picked;
  const taken = new Set([product.id, ...picked.map((p) => p.id)]);
  const fill = (await listCategoryProducts(locale, home))
    .filter((p) => !taken.has(p.id))
    .sort(
      (a, b) => Number(b.inStock) - Number(a.inStock) || b.createdAt - a.createdAt || b.id - a.id,
    );
  return [...picked, ...fill].slice(0, RELATED_LIMIT);
}

const getRelatedIds = unstable_cache(
  async (productId: number): Promise<number[]> => {
    const rows = await db
      .select({ id: productRelations.relatedProductId })
      .from(productRelations)
      .where(eq(productRelations.productId, productId))
      .orderBy(asc(productRelations.sortOrder), asc(productRelations.type));
    return [...new Set(rows.map((r) => r.id))];
  },
  ["catalog:related-ids"],
  { tags: [tags.catalog], revalidate: CATALOG_CACHE_SECONDS },
);

export const FEATURED_LIMIT = 8;

/**
 * "منتجات مميزة" بالرئيسية: `isFeatured` بترتيب `featuredSort`، الفعّالة بس (نفس `listProducts`).
 */
export async function listFeaturedProducts(locale: Locale): Promise<ListProduct[]> {
  const ids = await getFeaturedIds();
  if (ids.length === 0) return [];
  const listed = await listProducts(locale, await activeCategoryIds(locale), ids);
  const order = new Map(ids.map((id, i) => [id, i]));
  return listed.sort((a, b) => order.get(a.id)! - order.get(b.id)!).slice(0, FEATURED_LIMIT);
}

const getFeaturedIds = unstable_cache(
  async (): Promise<number[]> => {
    const rows = await db
      .select({ id: products.id })
      .from(products)
      .where(and(eq(products.isFeatured, true), eq(products.status, "active")))
      .orderBy(asc(products.featuredSort), desc(products.createdAt), desc(products.id))
      // هامش لمنتجات بتصنيف معطّل أو بدون متغير فعّال (بتنفلتر بـ listProducts)
      .limit(FEATURED_LIMIT * 3);
    return rows.map((r) => r.id);
  },
  ["catalog:featured-ids"],
  { tags: [tags.catalog], revalidate: CATALOG_CACHE_SECONDS },
);

/** منتج واحد فعّال بالـ id (هدف بانر الرئيسية) — null إذا مش ظاهر بالمتجر */
export async function findListedProduct(
  locale: Locale,
  productId: number,
): Promise<ListProduct | null> {
  const [product] = await listProducts(locale, await activeCategoryIds(locale), [productId]);
  return product ?? null;
}

export type Brand = {
  id: number;
  slug: string;
  /** لاتيني كما على العبوة */
  name: string;
  nameAr: string | null;
  /** الشعار (رابط R2 العام) — null بدون شعار */
  logoUrl: string | null;
  updatedAt: number;
};

/** ماركة بالـ slug (واحد لكل اللغات). null ← 404 */
export const getBrand = unstable_cache(
  async (slug: string): Promise<Brand | null> => {
    const [row] = await db
      .select({
        id: brands.id,
        slug: brands.slug,
        name: brands.name,
        nameAr: brands.nameAr,
        logoKey: brands.logoKey,
        updatedAt: brands.updatedAt,
      })
      .from(brands)
      .where(eq(brands.slug, slug))
      .limit(1);
    if (!row) return null;
    const { logoKey, ...brand } = row;
    return {
      ...brand,
      nameAr: brand.nameAr?.trim() || null,
      logoUrl: logoKey ? publicUrl(logoKey) : null,
      updatedAt: brand.updatedAt.getTime(),
    };
  },
  ["catalog:brand"],
  { tags: [tags.catalog], revalidate: CATALOG_CACHE_SECONDS },
);

/** منتجات ماركة الظاهرة بالمتجر — من `listAllProducts` (مكاشة)، نفس شروط الظهور */
export async function listBrandProducts(locale: Locale, brandId: number): Promise<ListProduct[]> {
  const [ids, all] = await Promise.all([getBrandProductIds(brandId), listAllProducts(locale)]);
  const own = new Set(ids);
  return all.filter((p) => own.has(p.id));
}

const getBrandProductIds = unstable_cache(
  async (brandId: number): Promise<number[]> => {
    const rows = await db
      .select({ id: products.id })
      .from(products)
      .where(and(eq(products.brandId, brandId), eq(products.status, "active")));
    return rows.map((r) => r.id);
  },
  ["catalog:brand-product-ids"],
  { tags: [tags.catalog], revalidate: CATALOG_CACHE_SECONDS },
);

export type SitemapBrand = { slug: string; updatedAt: Date };

/**
 * الماركات اللي إلها منتج ظاهر بهاللغة (منتج فعّال، تصنيف فعّال، متغير فعّال) —
 * `generateStaticParams` و `sitemap.ts`. ماركة فاضية صفحتها 200 بس noindex ومش بالـ sitemap.
 * `updatedAt` = الأحدث بين الماركة ومنتجاتها.
 */
export const listSitemapBrands = unstable_cache(
  async (locale: Locale): Promise<SitemapBrand[]> => {
    const rows = await db
      .select({
        slug: brands.slug,
        updatedAt:
          sql<Date>`greatest(max(${brands.updatedAt}), max(${products.updatedAt}))`.mapWith(
            brands.updatedAt,
          ),
      })
      .from(brands)
      .innerJoin(products, eq(products.brandId, brands.id))
      .innerJoin(
        productTranslations,
        and(eq(productTranslations.productId, products.id), eq(productTranslations.locale, locale)),
      )
      .where(
        and(
          eq(products.status, "active"),
          inArray(products.categoryId, await activeCategoryIds(locale)),
          sql`exists (select 1 from ${productVariants} where ${productVariants.productId} = ${products.id} and ${productVariants.isActive})`,
        ),
      )
      .groupBy(brands.id, brands.slug)
      .orderBy(asc(brands.slug));
    return rows;
  },
  ["catalog:sitemap-brands"],
  { tags: [tags.catalog], revalidate: CATALOG_CACHE_SECONDS },
);

export type SitemapProduct = { slug: string; updatedAt: Date };

/** المنتجات الظاهرة بالمتجر مع آخر تعديل — `sitemap.ts`. نفس شروط `listProductSlugs` */
export const listSitemapProducts = unstable_cache(
  async (locale: Locale): Promise<SitemapProduct[]> => {
    const rows = await db
      .selectDistinct({
        slug: productTranslations.slug,
        updatedAt: products.updatedAt,
      })
      .from(products)
      .innerJoin(
        productTranslations,
        and(eq(productTranslations.productId, products.id), eq(productTranslations.locale, locale)),
      )
      .innerJoin(
        productVariants,
        and(eq(productVariants.productId, products.id), eq(productVariants.isActive, true)),
      )
      .where(
        and(
          eq(products.status, "active"),
          inArray(products.categoryId, await activeCategoryIds(locale)),
        ),
      );
    return rows;
  },
  ["catalog:sitemap-products"],
  { tags: [tags.catalog], revalidate: CATALOG_CACHE_SECONDS },
);
