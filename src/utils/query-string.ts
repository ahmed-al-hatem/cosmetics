type Value = string | number | boolean | null | undefined;
export type QueryParams = Record<string, Value | readonly Value[]>;

const isEmpty = (v: Value) => v === undefined || v === null || v === "";

/**
 * query string ثابت لنفس الفلاتر (مفيد للـ canonical والكاش والروابط المشتركة):
 * بيشيل القيم الفاضية، المفاتيح مرتبة، والـ arrays مفاتيح مكررة بترتيبها.
 * بيرجّع "" أو "?a=1&b=2".
 */
export function buildQueryString(params: QueryParams): string {
  const search = new URLSearchParams();
  for (const key of Object.keys(params).sort()) {
    const raw = params[key];
    const values = Array.isArray(raw) ? raw : [raw as Value];
    for (const v of values) {
      if (!isEmpty(v)) search.append(key, String(v));
    }
  }
  const qs = search.toString();
  return qs ? `?${qs}` : "";
}
