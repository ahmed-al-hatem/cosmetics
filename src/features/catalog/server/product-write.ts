import "server-only";
import { and, eq, inArray, like, ne, or } from "drizzle-orm";
import { db, type Tx } from "@/db";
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
import { applyStockMovement, lockVariants } from "@/features/inventory/server/movements";
import { getStorage } from "@/lib/storage";
import { isOwnImageKey, productSlugBase, uniqueSlug } from "../admin";
import { ProductError } from "../errors";
import type { ProductInput } from "../schemas";
import { reindexSearchText } from "./search";

/**
 * كتابة المنتجات من اللوحة. كل دالة بتاخد `adminId` (من `requireAdmin()` بالـ action) — المخزون
 * بيتسجّل باسمه بـ `stock_movements`. الـ actions (`admin-actions.ts`) بتعمل الـ revalidate بعدها.
 */

export const INITIAL_STOCK_NOTE = "المخزون الأولي";
export const FORM_STOCK_NOTE = "تعديل من صفحة المنتج";

/** اللي تغيّر — الـ action بيحسب منه صفحات المتجر اللي لازم تتجدّد */
export type ProductChange = {
  productId: number;
  /** الـ slug القديم والجديد (إذا تغيّر) */
  slugs: string[];
  categoryIds: number[];
  brandIds: number[];
};

type Category = { id: number; parentId: number | null };

/**
 * التصنيف لازم يكون موجود، ومستوى أخير: تصنيف إله أبناء ← لازم يختار الفرعي
 * (canvas: «اختر التصنيف والتصنيف الفرعي»). تصنيف مستوى أول بدون أبناء مقبول.
 */
async function checkCategory(tx: Tx, categoryId: number): Promise<Category> {
  const [category] = await tx
    .select({ id: categories.id, parentId: categories.parentId })
    .from(categories)
    .where(eq(categories.id, categoryId));
  if (!category) throw new ProductError("CATEGORY_INVALID");
  const [child] = await tx
    .select({ id: categories.id })
    .from(categories)
    .where(eq(categories.parentId, categoryId))
    .limit(1);
  if (child) throw new ProductError("CATEGORY_INVALID");
  return category;
}

/** slug فاضي بين كل منتجات اللغة (ما عدا المنتج نفسه) */
export async function freeSlug(tx: Tx, name: string, productId: number | null): Promise<string> {
  const base = productSlugBase(name);
  const rows = await tx
    .select({ slug: productTranslations.slug })
    .from(productTranslations)
    .where(
      and(
        eq(productTranslations.locale, "ar"),
        or(eq(productTranslations.slug, base), like(productTranslations.slug, `${base}-%`)),
        productId === null ? undefined : ne(productTranslations.productId, productId),
      ),
    );
  return uniqueSlug(base, new Set(rows.map((r) => r.slug)));
}

/**
 * إنشاء أو تعديل منتج مع ترجمته العربية، أحجامه، مخزونه وصوره — transaction واحدة.
 *
 * - الـ slug بيتولّد من الاسم وهو مسودة بس؛ بعد أول نشر بيثبت (رابط ممكن جوجل فهرسه).
 * - مخزون حجم جديد ← حركة `restock` («المخزون الأولي»)؛ تعديل كمية حجم موجود ← حركة بالفرق، بشرط
 *   الكمية بالـ DB لسا متل ما انفتح الفورم (`STOCK_CHANGED`) وما بتنزل تحت المحجوز.
 * - تاريخ الانتهاء بيسجّل دفعة (`stock_batches`) للكمية المضافة بهالحفظ.
 * - حجم انشال من الفورم ← `isActive = false` (مش حذف: سجل الحركات والطلبات بيضل).
 * - بيرجّع مفاتيح الصور اللي انشالت — المستدعي بيحذفها من R2 بعد الـ commit.
 */
export async function saveProduct(
  adminId: string,
  input: ProductInput,
): Promise<{ change: ProductChange; removedImageKeys: string[]; status: "draft" | "active" }> {
  const status = input.intent === "publish" ? "active" : "draft";

  return db.transaction(async (tx) => {
    const productId = input.id ?? null;

    let before: {
      status: string;
      categoryId: number;
      brandId: number | null;
      slug: string | null;
      name: string | null;
    } | null = null;
    if (productId !== null) {
      const [row] = await tx
        .select({
          status: products.status,
          categoryId: products.categoryId,
          brandId: products.brandId,
          slug: productTranslations.slug,
          name: productTranslations.name,
        })
        .from(products)
        .leftJoin(
          productTranslations,
          and(eq(productTranslations.productId, products.id), eq(productTranslations.locale, "ar")),
        )
        .where(eq(products.id, productId))
        .for("update", { of: products });
      if (!row) throw new ProductError("PRODUCT_NOT_FOUND");
      before = row;
    }

    await checkCategory(tx, input.categoryId);
    if (input.brandId !== null) {
      const [brand] = await tx
        .select({ id: brands.id })
        .from(brands)
        .where(eq(brands.id, input.brandId));
      if (!brand) throw new ProductError("BRAND_INVALID");
    }
    if (!input.images.every((i) => isOwnImageKey(i.storageKey, productId))) {
      throw new ProductError("PRODUCT_IMAGE_INVALID");
    }

    /* ── المنتج ── */
    const productValues = {
      categoryId: input.categoryId,
      brandId: input.brandId,
      status,
      hasVariants: input.hasVariants,
      isFeatured: input.isFeatured,
      desi: input.desi,
    } as const;
    let id: number;
    if (productId === null) {
      const [created] = await tx
        .insert(products)
        .values(productValues)
        .returning({ id: products.id });
      id = created.id;
    } else {
      id = productId;
      // updatedAt بيتحدّث لحاله ($onUpdate)
      await tx.update(products).set(productValues).where(eq(products.id, id));
    }

    /* ── الترجمة + الـ slug ── */
    const keepSlug = before?.slug && (before.status !== "draft" || before.name === input.name);
    const slug = keepSlug ? before!.slug! : await freeSlug(tx, input.name, productId);
    const translation = {
      name: input.name,
      slug,
      description: input.description,
      usage: input.usage,
      ingredients: input.ingredients,
      warnings: input.warnings,
    };
    await tx
      .insert(productTranslations)
      .values({ productId: id, locale: "ar", ...translation })
      .onConflictDoUpdate({
        target: [productTranslations.productId, productTranslations.locale],
        set: translation,
      });
    await reindexSearchText(tx, { productIds: [id] });

    /* ── الأحجام والمخزون ── */
    const existing =
      productId === null
        ? []
        : await tx
            .select({
              id: productVariants.id,
              onHand: productVariants.stockOnHand,
              reserved: productVariants.stockReserved,
            })
            .from(productVariants)
            .where(eq(productVariants.productId, id));
    const existingById = new Map(existing.map((v) => [v.id, v]));
    if (input.variants.some((v) => v.id !== undefined && !existingById.has(v.id))) {
      throw new ProductError("PRODUCT_NOT_FOUND");
    }

    const stockEdits = input.variants.filter(
      (v) => v.id !== undefined && v.stockBefore !== undefined && v.stock !== v.stockBefore,
    );
    await lockVariants(
      tx,
      stockEdits.map((v) => v.id!),
    );
    // بعد القفل: القيم الحالية (طلب ممكن يكون انشحن أو انحجز بين القراءة والقفل)
    const locked = stockEdits.length
      ? await tx
          .select({
            id: productVariants.id,
            onHand: productVariants.stockOnHand,
            reserved: productVariants.stockReserved,
          })
          .from(productVariants)
          .where(
            inArray(
              productVariants.id,
              stockEdits.map((v) => v.id!),
            ),
          )
      : [];
    const lockedById = new Map(locked.map((v) => [v.id, v]));

    // افتراضي واحد بالمنتج (unique index) — منشيله عن الكل قبل ما نحدّد الجديد
    if (existing.length) {
      await tx
        .update(productVariants)
        .set({ isDefault: false })
        .where(eq(productVariants.productId, id));
    }

    let addedStock = false;
    const keptIds: number[] = [];
    for (const [i, v] of input.variants.entries()) {
      const values = {
        isDefault: !input.hasVariants,
        optionLabel: input.hasVariants ? { ar: v.label } : null,
        priceUsdCents: v.price,
        compareAtPriceUsdCents: v.compareAt,
        lowStockThreshold: input.lowStockThreshold,
        sortOrder: i,
        isActive: true,
      };

      let variantId: number;
      let delta: number;
      if (v.id === undefined) {
        const [created] = await tx
          .insert(productVariants)
          .values({ productId: id, ...values })
          .returning({ id: productVariants.id });
        variantId = created.id;
        delta = v.stock;
      } else {
        variantId = v.id;
        await tx.update(productVariants).set(values).where(eq(productVariants.id, v.id));
        const current = lockedById.get(v.id);
        if (!current) {
          delta = 0;
        } else {
          if (current.onHand !== v.stockBefore) {
            throw new ProductError("STOCK_CHANGED", { index: i });
          }
          if (v.stock < current.reserved) {
            throw new ProductError("STOCK_BELOW_RESERVED", {
              index: i,
              reserved: current.reserved,
            });
          }
          delta = v.stock - current.onHand;
        }
      }
      keptIds.push(variantId);
      if (delta === 0) continue;

      let batchId: number | null = null;
      if (delta > 0 && input.expiry) {
        const [batch] = await tx
          .insert(stockBatches)
          .values({ variantId, quantity: delta, expiryDate: input.expiry, createdBy: adminId })
          .returning({ id: stockBatches.id });
        batchId = batch.id;
      }
      if (delta > 0) addedStock = true;
      await applyStockMovement(tx, {
        variantId,
        type: v.id === undefined || delta > 0 ? "restock" : "count_adjustment",
        onHandDelta: delta,
        batchId,
        note: v.id === undefined ? INITIAL_STOCK_NOTE : FORM_STOCK_NOTE,
        createdBy: adminId,
      });
    }
    if (input.expiry && !addedStock) throw new ProductError("EXPIRY_NEEDS_STOCK");

    const dropped = existing.map((v) => v.id).filter((vid) => !keptIds.includes(vid));
    if (dropped.length) {
      await tx
        .update(productVariants)
        .set({ isActive: false })
        .where(inArray(productVariants.id, dropped));
    }

    /* ── الصور ── */
    const oldImages =
      productId === null
        ? []
        : await tx
            .select({ storageKey: productImages.storageKey })
            .from(productImages)
            .where(eq(productImages.productId, id));
    const keys = input.images.map((img) => img.storageKey);
    const removedImageKeys = oldImages.map((o) => o.storageKey).filter((k) => !keys.includes(k));
    await tx.delete(productImages).where(eq(productImages.productId, id));
    if (input.images.length) {
      await tx.insert(productImages).values(
        input.images.map((img, i) => ({
          productId: id,
          storageKey: img.storageKey,
          width: img.width,
          height: img.height,
          sortOrder: i,
        })),
      );
    }

    return {
      status,
      removedImageKeys,
      change: {
        productId: id,
        slugs: [...new Set([before?.slug, slug].filter((s): s is string => !!s))],
        categoryIds: [...new Set([before?.categoryId, input.categoryId].filter(isNumber))],
        brandIds: [...new Set([before?.brandId, input.brandId].filter(isNumber))],
      },
    };
  });
}

const isNumber = (n: number | null | undefined): n is number => typeof n === "number";

/** حذف صور انشالت من R2 — بعد الـ commit، وفشله ما بيأثر على الحفظ (ملف يتيم بس) */
export async function deleteProductImages(keys: string[]): Promise<void> {
  await Promise.all(
    keys.map((key) =>
      getStorage()
        .delete("public", key)
        .catch((e) => console.error("product image delete failed", key, e)),
    ),
  );
}

/** نجمة «مميز» أو الحالة (أرشفة / إرجاع كمسودة) — بيرجّع اللي تغيّر للـ revalidate */
export async function updateProductFlags(
  productId: number,
  set: { isFeatured?: boolean; status?: "archived" | "draft" },
): Promise<ProductChange> {
  const [row] = await db
    .update(products)
    .set(set)
    .where(eq(products.id, productId))
    .returning({ categoryId: products.categoryId, brandId: products.brandId });
  if (!row) throw new ProductError("PRODUCT_NOT_FOUND");
  const [t] = await db
    .select({ slug: productTranslations.slug })
    .from(productTranslations)
    .where(and(eq(productTranslations.productId, productId), eq(productTranslations.locale, "ar")));
  return {
    productId,
    slugs: t ? [t.slug] : [],
    categoryIds: [row.categoryId],
    brandIds: row.brandId === null ? [] : [row.brandId],
  };
}

/**
 * المسارات الداخلية لصفحات المتجر اللي بتعرض المنتج: صفحته، تصنيفه (والأب)، كل المنتجات،
 * الرئيسية، وصفحة الماركة.
 */
export async function storefrontPaths(change: ProductChange): Promise<`/${string}`[]> {
  const paths: `/${string}`[] = ["/", "/products"];
  for (const slug of change.slugs) paths.push(`/products/${slug}`);

  if (change.categoryIds.length) {
    const rows = await db
      .select({
        id: categories.id,
        parentId: categories.parentId,
        slug: categoryTranslations.slug,
      })
      .from(categories)
      .innerJoin(
        categoryTranslations,
        and(
          eq(categoryTranslations.categoryId, categories.id),
          eq(categoryTranslations.locale, "ar"),
        ),
      );
    const byId = new Map(rows.map((r) => [r.id, r]));
    for (const id of change.categoryIds) {
      const category = byId.get(id);
      if (!category) continue;
      const parent = category.parentId === null ? null : byId.get(category.parentId);
      if (parent) {
        paths.push(`/${parent.slug}`, `/${parent.slug}/${category.slug}`);
      } else {
        paths.push(`/${category.slug}`);
      }
    }
  }

  if (change.brandIds.length) {
    const rows = await db
      .select({ slug: brands.slug })
      .from(brands)
      .where(inArray(brands.id, change.brandIds));
    for (const r of rows) paths.push(`/brands/${r.slug}`);
  }
  return [...new Set(paths)];
}
