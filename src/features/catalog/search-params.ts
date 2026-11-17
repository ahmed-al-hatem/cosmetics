import { parseAsBoolean, parseAsInteger, parseAsStringLiteral } from "nuqs";
import { DEFAULT_LIST_STATE, LIST_SORTS } from "./listing";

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
