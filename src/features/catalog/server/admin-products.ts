import "server-only";
import {
  and,
  asc,
  count,
  desc,
  eq,
  exists,
  ilike,
  inArray,
  ne,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { db } from "@/db";
import {
  brands,
  categories,
  categoryTranslations,
  productImages,
  productTranslations,
  productVariants,
  products,
  stockBatches,
} from "@/db/schema";
import { getCurrentRate, getSettings } from "@/features/settings/server/settings";
import { publicUrl } from "@/lib/storage";
import { usdCentsToTry } from "@/utils/money";
import {
  ADMIN_PRODUCT_TABS,
  ADMIN_PRODUCTS_PAGE_SIZE,
  type AdminProductTab,
  type AdminProductsQuery,
} from "../admin";
import { escapeLike, parseSearchQuery } from "../search";

/**
 * قراءات اللوحة للمنتجات. الصلاحية من الـ layout (`requireAdminPage`) — ما بيستدعيه غير صفحات
 * تحت `(admin)`. مش مكاشة: الأدمن لازم يشوف آخر حالة (المخزون بيتغيّر مع كل طلب).
 */

type Status = (typeof products.$inferSelect)["status"];

/* ───────────────────────── List ───────────────────────── */

export type AdminProductRow = {
  id: number;
  name: string;
  status: Status;
  isFeatured: boolean;
  categoryName: string | null;
  imageUrl: string | null;
  sku: string | null;
  /** أرخص حجم فعّال */
  priceUsdCents: number | null;
  priceTry: number | null;
  variantCount: number;
  available: number;
  reserved: number;
  /** حجم فعّال واحد على الأقل بحد التنبيه أو نافد */
  low: boolean;
};

export type AdminProductsList = {
  rows: AdminProductRow[];
  total: number;
  page: number;
  pageCount: number;
  tabCounts: Record<AdminProductTab, number>;
};

const available = sql`${productVariants.stockOnHand} - ${productVariants.stockReserved}`;

/** متغير فعّال بحد التنبيه (تبعه أو الافتراضي من الإعدادات) */
function lowVariantExists(defaultThreshold: number): SQL {
  return exists(
    db
      .select({ one: sql`1` })
      .from(productVariants)
      .where(
        and(
          eq(productVariants.productId, products.id),
          eq(productVariants.isActive, true),
          sql`${available} <= coalesce(${productVariants.lowStockThreshold}, ${defaultThreshold})`,
        ),
      ),
  );
}

/** الاسم (مطبّع، كل كلمة لازم تطلع — نفس بحث المتجر) أو SKU / باركود حجم */
function searchWhere(q: string): SQL | undefined {
  const parsed = parseSearchQuery(q);
  if (!parsed) return undefined;
  const code = `%${escapeLike(q.trim())}%`;
  return or(
    and(
      ...parsed.terms.map((term) => ilike(productTranslations.searchText, `%${escapeLike(term)}%`)),
    ),
    exists(
      db
        .select({ one: sql`1` })
        .from(productVariants)
        .where(
          and(
            eq(productVariants.productId, products.id),
            or(ilike(productVariants.sku, code), ilike(productVariants.barcode, code)),
          ),
        ),
    ),
  );
}

function tabWhere(tab: AdminProductTab, defaultThreshold: number): SQL | undefined {
  switch (tab) {
    case "all":
      return ne(products.status, "archived");
    case "low":
      return and(ne(products.status, "archived"), lowVariantExists(defaultThreshold));
    default:
      return eq(products.status, tab);
  }
}

const arTranslation = and(
  eq(productTranslations.productId, products.id),
  eq(productTranslations.locale, "ar"),
);

export async function listAdminProducts(query: AdminProductsQuery): Promise<AdminProductsList> {
  const [settings, rate] = await Promise.all([getSettings(), getCurrentRate()]);
  const threshold = settings.inventory.defaultLowStockThreshold;
  const base = searchWhere(query.q);

  const counts = await Promise.all(
    ADMIN_PRODUCT_TABS.map((tab) =>
      db
        .select({ n: count() })
        .from(products)
        .leftJoin(productTranslations, arTranslation)
        .where(and(base, tabWhere(tab, threshold)))
        .then(([r]) => [tab, r.n] as const),
    ),
  );
  const tabCounts = Object.fromEntries(counts) as Record<AdminProductTab, number>;
  const total = tabCounts[query.tab];
  const pageCount = Math.max(1, Math.ceil(total / ADMIN_PRODUCTS_PAGE_SIZE));
  const page = Math.min(query.page, pageCount);

  const rows = await db
    .select({
      id: products.id,
      name: productTranslations.name,
      status: products.status,
      isFeatured: products.isFeatured,
      categoryName: categoryTranslations.name,
    })
    .from(products)
    .leftJoin(productTranslations, arTranslation)
    .leftJoin(
      categoryTranslations,
      and(
        eq(categoryTranslations.categoryId, products.categoryId),
        eq(categoryTranslations.locale, "ar"),
      ),
    )
    .where(and(base, tabWhere(query.tab, threshold)))
    .orderBy(desc(products.updatedAt), desc(products.id))
    .limit(ADMIN_PRODUCTS_PAGE_SIZE)
    .offset((page - 1) * ADMIN_PRODUCTS_PAGE_SIZE);

  const ids = rows.map((r) => r.id);
  const [variants, images] = ids.length
    ? await Promise.all([
        db
          .select({
            productId: productVariants.productId,
            sku: productVariants.sku,
            price: productVariants.priceUsdCents,
            onHand: productVariants.stockOnHand,
            reserved: productVariants.stockReserved,
            low: productVariants.lowStockThreshold,
          })
          .from(productVariants)
          .where(and(inArray(productVariants.productId, ids), eq(productVariants.isActive, true)))
          .orderBy(asc(productVariants.sortOrder), asc(productVariants.id)),
        db
          .selectDistinctOn([productImages.productId], {
            productId: productImages.productId,
            storageKey: productImages.storageKey,
          })
          .from(productImages)
          .where(inArray(productImages.productId, ids))
          .orderBy(productImages.productId, asc(productImages.sortOrder), asc(productImages.id)),
      ])
    : [[], []];

  const imageOf = new Map(images.map((i) => [i.productId, i.storageKey]));

  return {
    total,
    page,
    pageCount,
    tabCounts,
    rows: rows.map((r) => {
      const vs = variants.filter((v) => v.productId === r.id);
      const price = vs.length ? Math.min(...vs.map((v) => v.price)) : null;
      const key = imageOf.get(r.id);
      return {
        ...r,
        name: r.name ?? "",
        imageUrl: key ? publicUrl(key) : null,
        sku: vs.find((v) => v.sku)?.sku ?? null,
        priceUsdCents: price,
        priceTry: price === null ? null : usdCentsToTry(price, rate),
        variantCount: vs.length,
        available: vs.reduce((a, v) => a + v.onHand - v.reserved, 0),
        reserved: vs.reduce((a, v) => a + v.reserved, 0),
        low: vs.some((v) => v.onHand - v.reserved <= (v.low ?? threshold)),
      };
    }),
  };
}

/* ───────────────────────── Form ───────────────────────── */

export type CategoryOption = {
  id: number;
  name: string;
  isActive: boolean;
  children: { id: number; name: string; isActive: boolean }[];
};

/** شجرة التصنيفات (مستويين) للفورم — المعطّلة كمان (الأدمن بيشوف وين المنتج حتى لو مخفي) */
export async function listCategoryOptions(): Promise<CategoryOption[]> {
  const rows = await db
    .select({
      id: categories.id,
      parentId: categories.parentId,
      isActive: categories.isActive,
      name: categoryTranslations.name,
    })
    .from(categories)
    .innerJoin(
      categoryTranslations,
      and(
        eq(categoryTranslations.categoryId, categories.id),
        eq(categoryTranslations.locale, "ar"),
      ),
    )
    .orderBy(asc(categories.sortOrder), asc(categories.id));

  const roots = rows
    .filter((r) => r.parentId === null)
    .map((r) => ({
      id: r.id,
      name: r.name,
      isActive: r.isActive,
      children: [] as CategoryOption["children"],
    }));
  const byId = new Map(roots.map((r) => [r.id, r]));
  for (const r of rows) {
    if (r.parentId !== null) {
      byId.get(r.parentId)?.children.push({ id: r.id, name: r.name, isActive: r.isActive });
    }
  }
  return roots;
}

export type BrandOption = { id: number; name: string; nameAr: string | null };

export async function listBrandOptions(): Promise<BrandOption[]> {
  return db
    .select({ id: brands.id, name: brands.name, nameAr: brands.nameAr })
    .from(brands)
    .orderBy(asc(brands.name));
}

export type AdminProductForm = {
  id: number;
  status: Status;
  slug: string;
  name: string;
  categoryId: number;
  brandId: number | null;
  hasVariants: boolean;
  isFeatured: boolean;
  desi: string | null;
  description: string | null;
  usage: string | null;
  ingredients: string | null;
  warnings: string | null;
  variants: {
    id: number;
    label: string;
    priceUsdCents: number;
    compareAtPriceUsdCents: number | null;
    stockOnHand: number;
    stockReserved: number;
    lowStockThreshold: number | null;
  }[];
  images: { storageKey: string; width: number; height: number; url: string }[];
  /** أقرب انتهاء لدفعة مش منتهية (للعرض بس) */
  nearestExpiry: string | null;
};

/** المنتج للفورم (تعديل). null ← مش موجود (404) */
export async function loadAdminProductForm(id: number): Promise<AdminProductForm | null> {
  const [row] = await db
    .select({
      id: products.id,
      status: products.status,
      categoryId: products.categoryId,
      brandId: products.brandId,
      hasVariants: products.hasVariants,
      isFeatured: products.isFeatured,
      desi: products.desi,
      slug: productTranslations.slug,
      name: productTranslations.name,
      description: productTranslations.description,
      usage: productTranslations.usage,
      ingredients: productTranslations.ingredients,
      warnings: productTranslations.warnings,
    })
    .from(products)
    .leftJoin(productTranslations, arTranslation)
    .where(eq(products.id, id));
  if (!row) return null;

  const [variants, images, [expiry]] = await Promise.all([
    db
      .select()
      .from(productVariants)
      .where(and(eq(productVariants.productId, id), eq(productVariants.isActive, true)))
      .orderBy(asc(productVariants.sortOrder), asc(productVariants.id)),
    db
      .select()
      .from(productImages)
      .where(eq(productImages.productId, id))
      .orderBy(asc(productImages.sortOrder), asc(productImages.id)),
    db
      .select({ date: sql<string | null>`min(${stockBatches.expiryDate})` })
      .from(stockBatches)
      .innerJoin(productVariants, eq(productVariants.id, stockBatches.variantId))
      .where(and(eq(productVariants.productId, id), eq(stockBatches.isDepleted, false))),
  ]);

  return {
    ...row,
    slug: row.slug ?? "",
    name: row.name ?? "",
    description: row.description ?? null,
    usage: row.usage ?? null,
    ingredients: row.ingredients ?? null,
    warnings: row.warnings ?? null,
    variants: variants.map((v) => ({
      id: v.id,
      label: v.optionLabel?.ar ?? "",
      priceUsdCents: v.priceUsdCents,
      compareAtPriceUsdCents: v.compareAtPriceUsdCents,
      stockOnHand: v.stockOnHand,
      stockReserved: v.stockReserved,
      lowStockThreshold: v.lowStockThreshold,
    })),
    images: images.map((i) => ({
      storageKey: i.storageKey,
      width: i.width ?? 1,
      height: i.height ?? 1,
      url: publicUrl(i.storageKey),
    })),
    nearestExpiry: expiry?.date ?? null,
  };
}
