import "server-only";
import { and, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import { db, type Executor } from "@/db";
import { brands, productTranslations, products } from "@/db/schema";
import type { Locale } from "@/config/site";
import type { ListProduct } from "../listing";
import { SEARCH_RESULT_LIMIT, buildSearchText, escapeLike, parseSearchQuery } from "../search";
import { listAllProducts } from "./queries";

/**
 * بحث صفحة `/search?q=` (dynamic، noindex). المطابقة على `search_text` (فهرس GIN بـ pg_trgm):
 * كل كلمة من السؤال لازم تطلع بالنص (`ILIKE`)، أو النص كامل قريب كفاية (`<%` = word_similarity
 * ≥ 0.6 — غلطة إملائية صغيرة). الترتيب بالتشابه.
 *
 * النتيجة بس ids؛ البيانات المسعّرة من `listAllProducts` (مكاشة، نفس شروط الظهور بالمتجر)،
 * فما في كاش جديد لكل سؤال، ومنتج بتصنيف معطّل أو بدون متغير فعّال ما بيطلع.
 */
export async function searchProducts(locale: Locale, raw: string): Promise<ListProduct[]> {
  const query = parseSearchQuery(raw);
  if (!query) return [];

  const allTerms = and(
    ...query.terms.map((term) => ilike(productTranslations.searchText, `%${escapeLike(term)}%`)),
  );
  const similar = sql`${query.text} <% ${productTranslations.searchText}`;

  const rows = await db
    .select({ id: productTranslations.productId })
    .from(productTranslations)
    .innerJoin(products, eq(products.id, productTranslations.productId))
    .where(
      and(
        eq(productTranslations.locale, locale),
        eq(products.status, "active"),
        or(allTerms, similar),
      ),
    )
    .orderBy(
      desc(sql`word_similarity(${query.text}, ${productTranslations.searchText})`),
      desc(products.id),
    )
    .limit(SEARCH_RESULT_LIMIT);
  if (rows.length === 0) return [];

  const rank = new Map(rows.map((r, i) => [r.id, i]));
  return (await listAllProducts(locale))
    .filter((p) => rank.has(p.id))
    .sort((a, b) => rank.get(a.id)! - rank.get(b.id)!);
}

/**
 * يعيد حساب `search_text` لترجمات منتجات (`productIds`) أو لكل منتجات ماركة (`brandId`).
 * أي كتابة بتغيّر اسم منتج، ماركته، أو اسم ماركة (`name` / `name_ar`) لازم تستدعيها بنفس
 * الـ transaction — جلسات اللوحة والاستيراد (8.x).
 */
export async function reindexSearchText(
  tx: Executor,
  target: { productIds: number[] } | { brandId: number },
): Promise<number> {
  if ("productIds" in target && target.productIds.length === 0) return 0;
  const rows = await tx
    .select({
      productId: productTranslations.productId,
      locale: productTranslations.locale,
      name: productTranslations.name,
      brandName: brands.name,
      brandNameAr: brands.nameAr,
    })
    .from(productTranslations)
    .innerJoin(products, eq(products.id, productTranslations.productId))
    .leftJoin(brands, eq(brands.id, products.brandId))
    .where(
      "productIds" in target
        ? inArray(productTranslations.productId, target.productIds)
        : eq(products.brandId, target.brandId),
    );

  for (const row of rows) {
    const searchText = buildSearchText({
      name: row.name,
      brand: row.brandName === null ? null : { name: row.brandName, nameAr: row.brandNameAr },
    });
    await tx
      .update(productTranslations)
      .set({ searchText })
      .where(
        and(
          eq(productTranslations.productId, row.productId),
          eq(productTranslations.locale, row.locale),
        ),
      );
  }
  return rows.length;
}
