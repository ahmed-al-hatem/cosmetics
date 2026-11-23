import "server-only";
import { and, asc, count, eq, isNull, max, ne, sql } from "drizzle-orm";
import { db, type Executor, type Tx } from "@/db";
import { publicUrl } from "@/lib/storage";
import { brands, categories, categoryTranslations, products } from "@/db/schema";
import { BrandError, CategoryError } from "../errors";
import type { BrandInput, CategoryInput } from "../schemas";
import { reindexSearchText } from "./search";

/**
 * هيكل الكتالوج باللوحة (جلسة 8.3): التصنيفات (مستويين) والماركات — قراءة الصفحات والكتابة.
 * الـ actions (`structure-actions.ts`) بتعمل `requireAdmin()` قبل، والـ revalidate بعد الـ commit
 * بالمسارات اللي بترجعها هالدوال (`paths`).
 *
 * الحذف: التصنيف بيتأرشف (`isActive = false`) وما بينحذف. الماركة بتنحذف بس إذا ما عليها ولا منتج.
 */

type StorePath = `/${string}`;

/* ═════════════════════════ القراءة ═════════════════════════ */

export type AdminCategory = {
  id: number;
  parentId: number | null;
  name: string;
  slug: string;
  description: string | null;
  metaTitle: string | null;
  metaDescription: string | null;
  isActive: boolean;
  imageKey: string | null;
  imageUrl: string | null;
  /** منتجات غير مؤرشفة مربوطة بالتصنيف مباشرة */
  productCount: number;
  children: AdminCategory[];
};

/** الشجرة كاملة (المؤرشف كمان) بترتيب المتجر */
export async function listAdminCategories(): Promise<AdminCategory[]> {
  const counts = db
    .select({ categoryId: products.categoryId, n: count().as("n") })
    .from(products)
    .where(ne(products.status, "archived"))
    .groupBy(products.categoryId)
    .as("counts");

  const rows = await db
    .select({
      id: categories.id,
      parentId: categories.parentId,
      isActive: categories.isActive,
      imageKey: categories.imageKey,
      name: categoryTranslations.name,
      slug: categoryTranslations.slug,
      description: categoryTranslations.description,
      metaTitle: categoryTranslations.metaTitle,
      metaDescription: categoryTranslations.metaDescription,
      productCount: sql<number>`coalesce(${counts.n}, 0)::int`,
    })
    .from(categories)
    .innerJoin(
      categoryTranslations,
      and(
        eq(categoryTranslations.categoryId, categories.id),
        eq(categoryTranslations.locale, "ar"),
      ),
    )
    .leftJoin(counts, eq(counts.categoryId, categories.id))
    .orderBy(asc(categories.sortOrder), asc(categories.id));

  const nodes = new Map(
    rows.map((r) => [
      r.id,
      {
        ...r,
        imageUrl: r.imageKey ? publicUrl(r.imageKey) : null,
        children: [] as AdminCategory[],
      },
    ]),
  );
  const roots: AdminCategory[] = [];
  for (const node of nodes.values()) {
    if (node.parentId === null) roots.push(node);
    else nodes.get(node.parentId)?.children.push(node);
  }
  return roots;
}

export type AdminBrand = {
  id: number;
  name: string;
  nameAr: string | null;
  slug: string;
  /** منتجات غير مؤرشفة */
  productCount: number;
  /** كل المنتجات (حتى المؤرشفة) — أكثر من 0 ← ما بتنحذف */
  totalCount: number;
  logoKey: string | null;
  logoUrl: string | null;
};

export async function listAdminBrands(): Promise<AdminBrand[]> {
  const rows = await db
    .select({
      id: brands.id,
      name: brands.name,
      nameAr: brands.nameAr,
      slug: brands.slug,
      logoKey: brands.logoKey,
      productCount: sql<number>`(count(${products.id}) filter (where ${products.status} <> 'archived'))::int`,
      totalCount: sql<number>`count(${products.id})::int`,
    })
    .from(brands)
    .leftJoin(products, eq(products.brandId, brands.id))
    .groupBy(brands.id)
    .orderBy(asc(sql`lower(${brands.name})`));
  return rows.map((r) => ({ ...r, logoUrl: r.logoKey ? publicUrl(r.logoKey) : null }));
}

/* ═════════════════════════ التصنيفات ═════════════════════════ */

/**
 * صفحات المتجر اللي بتعرض هالتصنيفات: صفحة التصنيف، أبوه (شرائح الأبناء)، وأبناؤه (رابطهم فيه
 * slug الأب). بتنستدعى قبل التعديل (الروابط القديمة) وبعده (الجديدة). صفحات المنتجات بتتجدّد
 * بالـ tag (`tags.catalog`).
 */
export async function categoryPaths(exec: Executor, ids: number[]): Promise<StorePath[]> {
  const rows = await exec
    .select({ id: categories.id, parentId: categories.parentId, slug: categoryTranslations.slug })
    .from(categories)
    .innerJoin(
      categoryTranslations,
      and(
        eq(categoryTranslations.categoryId, categories.id),
        eq(categoryTranslations.locale, "ar"),
      ),
    );
  const byId = new Map(rows.map((r) => [r.id, r]));
  const paths: StorePath[] = ["/", "/products"];
  const addRoot = (root: { id: number; slug: string }) => {
    paths.push(`/${root.slug}`);
    for (const child of rows) {
      if (child.parentId === root.id) paths.push(`/${root.slug}/${child.slug}`);
    }
  };
  for (const id of ids) {
    const c = byId.get(id);
    if (!c) continue;
    const parent = c.parentId === null ? null : byId.get(c.parentId);
    addRoot(parent ?? c);
  }
  return [...new Set(paths)];
}

async function lockCategory(tx: Tx, id: number) {
  const [row] = await tx
    .select({ id: categories.id, parentId: categories.parentId, imageKey: categories.imageKey })
    .from(categories)
    .where(eq(categories.id, id))
    .for("update");
  if (!row) throw new CategoryError("CATEGORY_NOT_FOUND");
  return row;
}

const siblingsOf = (parentId: number | null) =>
  parentId === null ? isNull(categories.parentId) : eq(categories.parentId, parentId);

/** آخر الإخوة (تصنيف جديد أو منقول لأب تاني بيروح للآخر) */
async function nextSortOrder(tx: Tx, parentId: number | null): Promise<number> {
  const [row] = await tx
    .select({ max: max(categories.sortOrder) })
    .from(categories)
    .where(siblingsOf(parentId));
  return (row?.max ?? 0) + 10;
}

/**
 * إنشاء أو تعديل تصنيف (الترجمة العربية معه). المستويين بالكود (الـ schema ما بيمنع الثالث):
 * الأب لازم يكون مستوى أول، وتصنيف إله أبناء ما بينحط تحت أب. تصنيف فيه منتجات ما بياخد أبناء
 * (المنتج لازم يكون بتصنيف أخير — `checkCategory` بـ `product-write.ts`).
 * `removedImageKey` = صورة قديمة انشالت أو انبدلت — الـ action بيحذفها من R2 بعد الـ commit.
 */
export async function saveCategory(
  input: CategoryInput,
): Promise<{ categoryId: number; paths: StorePath[]; removedImageKey: string | null }> {
  return db.transaction(async (tx) => {
    const id = input.id ?? null;
    const before = id === null ? null : await lockCategory(tx, id);
    const pathsBefore = before ? await categoryPaths(tx, [before.id]) : [];

    if (input.parentId !== null) {
      if (input.parentId === id) throw new CategoryError("CATEGORY_PARENT_INVALID");
      const [parent] = await tx
        .select({ id: categories.id, parentId: categories.parentId })
        .from(categories)
        .where(eq(categories.id, input.parentId))
        .for("update");
      if (!parent) throw new CategoryError("CATEGORY_PARENT_INVALID");
      if (parent.parentId !== null) throw new CategoryError("CATEGORY_THIRD_LEVEL");

      if (id !== null) {
        const [child] = await tx
          .select({ id: categories.id })
          .from(categories)
          .where(eq(categories.parentId, id))
          .limit(1);
        if (child) throw new CategoryError("CATEGORY_THIRD_LEVEL");
      }

      if (before?.parentId !== input.parentId) {
        const [product] = await tx
          .select({ id: products.id })
          .from(products)
          .where(eq(products.categoryId, input.parentId))
          .limit(1);
        if (product) throw new CategoryError("CATEGORY_HAS_PRODUCTS");
      }
    }

    const [taken] = await tx
      .select({ id: categoryTranslations.categoryId })
      .from(categoryTranslations)
      .where(
        and(
          eq(categoryTranslations.locale, "ar"),
          eq(categoryTranslations.slug, input.slug),
          id === null ? undefined : ne(categoryTranslations.categoryId, id),
        ),
      )
      .limit(1);
    if (taken) throw new CategoryError("CATEGORY_SLUG_TAKEN");

    let categoryId: number;
    if (before === null) {
      const [row] = await tx
        .insert(categories)
        .values({
          parentId: input.parentId,
          imageKey: input.imageKey,
          sortOrder: await nextSortOrder(tx, input.parentId),
        })
        .returning({ id: categories.id });
      categoryId = row!.id;
    } else {
      categoryId = before.id;
      await tx
        .update(categories)
        .set({
          parentId: input.parentId,
          imageKey: input.imageKey,
          ...(before.parentId !== input.parentId && {
            sortOrder: await nextSortOrder(tx, input.parentId),
          }),
          updatedAt: new Date(),
        })
        .where(eq(categories.id, categoryId));
    }

    const translation = {
      name: input.name,
      slug: input.slug,
      description: input.description,
      metaTitle: input.metaTitle,
      metaDescription: input.metaDescription,
    };
    await tx
      .insert(categoryTranslations)
      .values({ categoryId, locale: "ar", ...translation })
      .onConflictDoUpdate({
        target: [categoryTranslations.categoryId, categoryTranslations.locale],
        set: translation,
      });

    const pathsAfter = await categoryPaths(tx, [categoryId]);
    const oldKey = before?.imageKey ?? null;
    return {
      categoryId,
      paths: [...new Set([...pathsBefore, ...pathsAfter])],
      removedImageKey: oldKey && oldKey !== input.imageKey ? oldKey : null,
    };
  });
}

/** سهم فوق/تحت: بيبدّل مع الأخ المجاور وبيعيد ترقيم الإخوة (10، 20، …) */
export async function moveCategory(
  categoryId: number,
  direction: "up" | "down",
): Promise<{ paths: StorePath[] }> {
  return db.transaction(async (tx) => {
    const category = await lockCategory(tx, categoryId);
    const siblings = await tx
      .select({ id: categories.id, sortOrder: categories.sortOrder })
      .from(categories)
      .where(siblingsOf(category.parentId))
      .orderBy(asc(categories.sortOrder), asc(categories.id))
      .for("update");

    const index = siblings.findIndex((s) => s.id === categoryId);
    const target = direction === "up" ? index - 1 : index + 1;
    if (target >= 0 && target < siblings.length) {
      [siblings[index], siblings[target]] = [siblings[target]!, siblings[index]!];
      for (const [i, s] of siblings.entries()) {
        const sortOrder = (i + 1) * 10;
        if (s.sortOrder !== sortOrder) {
          await tx
            .update(categories)
            .set({ sortOrder, updatedAt: new Date() })
            .where(eq(categories.id, s.id));
        }
      }
    }
    return { paths: await categoryPaths(tx, [categoryId]) };
  });
}

/** أرشفة أو إرجاع. المؤرشف (وأبناؤه ومنتجاته) بيختفي من المتجر ← 404 */
export async function setCategoryActive(
  categoryId: number,
  active: boolean,
): Promise<{ paths: StorePath[] }> {
  return db.transaction(async (tx) => {
    await lockCategory(tx, categoryId);
    await tx
      .update(categories)
      .set({ isActive: active, updatedAt: new Date() })
      .where(eq(categories.id, categoryId));
    return { paths: await categoryPaths(tx, [categoryId]) };
  });
}

/* ═════════════════════════ الماركات ═════════════════════════ */

const brandPath = (slug: string): StorePath => `/brands/${slug}`;

/**
 * إنشاء أو تعديل ماركة. تغيير `name` / `nameAr` ← `reindexSearchText` لمنتجاتها بنفس الـ
 * transaction (البحث بيطابق اسم الماركة). الـ slug الجديد بيغيّر رابط صفحتها.
 */
export async function saveBrand(
  input: BrandInput,
): Promise<{ brandId: number; paths: StorePath[]; removedLogoKey: string | null }> {
  return db.transaction(async (tx) => {
    const id = input.id ?? null;
    let before: {
      name: string;
      nameAr: string | null;
      slug: string;
      logoKey: string | null;
    } | null = null;
    if (id !== null) {
      const [row] = await tx
        .select({
          name: brands.name,
          nameAr: brands.nameAr,
          slug: brands.slug,
          logoKey: brands.logoKey,
        })
        .from(brands)
        .where(eq(brands.id, id))
        .for("update");
      if (!row) throw new BrandError("BRAND_NOT_FOUND");
      before = row;
    }

    const [taken] = await tx
      .select({ id: brands.id })
      .from(brands)
      .where(and(eq(brands.slug, input.slug), id === null ? undefined : ne(brands.id, id)))
      .limit(1);
    if (taken) throw new BrandError("BRAND_SLUG_TAKEN");

    const values = {
      name: input.name,
      nameAr: input.nameAr,
      slug: input.slug,
      logoKey: input.logoKey,
    };
    let brandId: number;
    if (id === null) {
      const [row] = await tx.insert(brands).values(values).returning({ id: brands.id });
      brandId = row!.id;
    } else {
      brandId = id;
      await tx
        .update(brands)
        .set({ ...values, updatedAt: new Date() })
        .where(eq(brands.id, id));
      if (before && (before.name !== input.name || before.nameAr !== input.nameAr)) {
        await reindexSearchText(tx, { brandId });
      }
    }

    const paths: StorePath[] = [brandPath(input.slug)];
    if (before && before.slug !== input.slug) paths.push(brandPath(before.slug));
    const oldLogo = before?.logoKey ?? null;
    // شعار انشال أو انبدل ← الـ action بيحذفه من R2 بعد الـ commit
    return {
      brandId,
      paths,
      removedLogoKey: oldLogo && oldLogo !== input.logoKey ? oldLogo : null,
    };
  });
}

/** حذف ماركة ما عليها ولا منتج (حتى المؤرشف) — غير هيك `BRAND_IN_USE`. شعارها بينحذف من R2 بعد */
export async function deleteBrand(
  brandId: number,
): Promise<{ paths: StorePath[]; removedLogoKey: string | null }> {
  return db.transaction(async (tx) => {
    const [brand] = await tx
      .select({ slug: brands.slug, logoKey: brands.logoKey })
      .from(brands)
      .where(eq(brands.id, brandId))
      .for("update");
    if (!brand) throw new BrandError("BRAND_NOT_FOUND");
    const [used] = await tx
      .select({ id: products.id })
      .from(products)
      .where(eq(products.brandId, brandId))
      .limit(1);
    if (used) throw new BrandError("BRAND_IN_USE");
    await tx.delete(brands).where(eq(brands.id, brandId));
    return { paths: [brandPath(brand.slug)], removedLogoKey: brand.logoKey };
  });
}
