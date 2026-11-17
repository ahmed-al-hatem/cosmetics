import { normalizeArabic } from "@/utils/arabic";

/**
 * البحث بالكتالوج (نقي). `product_translations.search_text` نسخة مطبّعة من اسم المنتج واسم
 * ماركته (اللاتيني والعربي)، والسؤال بيتطبّع بنفس الطريقة — فـ "مرطب للبشره" بيلاقي
 * "مُرطِّب للبشرة"، و "لاروش بوزيه" بيلاقي منتجات La Roche-Posay.
 */

/** أطول سؤال منقبله — الباقي بينقص (رابط `?q=` طويل ما بيوصل للـ DB) */
export const SEARCH_QUERY_MAX = 100;
/** أقصى عدد كلمات بالسؤال (كل كلمة شرط `ILIKE`) */
export const SEARCH_MAX_TERMS = 6;
/** أقصى عدد نتائج — المتجر كله ~500 منتج */
export const SEARCH_RESULT_LIMIT = 96;

/** `normalizeArabic` + الرموز (شرطة، نقطة، فاصلة…) ← مسافة: "La Roche-Posay" ← "la roche posay" */
export function normalizeSearch(text: string): string {
  return normalizeArabic(text)
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** قيمة `search_text` لترجمة منتج */
export function buildSearchText(input: {
  name: string;
  brand?: { name: string; nameAr: string | null } | null;
}): string {
  return normalizeSearch(
    [input.name, input.brand?.name, input.brand?.nameAr].filter(Boolean).join(" "),
  );
}

export type SearchQuery = {
  /** السؤال كامل مطبّع — للترتيب بالتشابه (`word_similarity`) */
  text: string;
  /** كلماته بدون تكرار — كل وحدة لازم تطلع بالنص (`ILIKE`) */
  terms: string[];
};

/** null ← سؤال فاضي (أو رموز بس) */
export function parseSearchQuery(raw: string | null | undefined): SearchQuery | null {
  const text = normalizeSearch((raw ?? "").slice(0, SEARCH_QUERY_MAX));
  if (!text) return null;
  const terms = [...new Set(text.split(" "))].slice(0, SEARCH_MAX_TERMS);
  return { text: terms.join(" "), terms };
}

/** `%` و `_` و `\` حرفيين جوا `ILIKE` (الـ escape الافتراضي بـ Postgres هو `\`) */
export function escapeLike(term: string): string {
  return term.replace(/[\\%_]/g, (c) => `\\${c}`);
}
