import { parseAsBoolean, parseAsInteger, parseAsStringLiteral } from "nuqs";
import { DEFAULT_LIST_STATE, DEFAULT_SEARCH_STATE, LIST_SORTS, SEARCH_SORTS } from "./listing";

/**
 * حالة قائمة المنتجات بالـ URL (nuqs، بالمتصفح بس — للكلاينت). القيم الافتراضية ما بتنكتب
 * بالرابط، فالرابط الأساسي بيضل نظيف و canonical الصفحة دايماً بدون query.
 * `?sort=price-asc&stock=true&page=2`
 */
export const listSearchParams = {
  sort: parseAsStringLiteral(LIST_SORTS).withDefault(DEFAULT_LIST_STATE.sort),
  stock: parseAsBoolean.withDefault(DEFAULT_LIST_STATE.inStock),
  page: parseAsInteger.withDefault(DEFAULT_LIST_STATE.page),
};

/** نتائج البحث (`/search?q=…&sort=…`): نفس الحالة، والترتيب الافتراضي "الأقرب". `q` مش هون —
 *  السيرفر بيقراه، و nuqs ما بيلمس المفاتيح اللي ما بيعرفها */
export const searchListParams = {
  ...listSearchParams,
  sort: parseAsStringLiteral(SEARCH_SORTS).withDefault(DEFAULT_SEARCH_STATE.sort),
};
