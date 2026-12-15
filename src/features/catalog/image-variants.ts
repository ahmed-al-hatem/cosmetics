/**
 * نسخ الصور المصغّرة (نقي — بدون server-only ولا DB ولا env): الـ loader تبع next/image (#6)
 * بيشتغل بالمتصفح وبيستورد نفس المقاسات وقاعدة التسمية من هون. المصدر الوحيد للأرقام والأسماء.
 *
 * التسمية: `<المفتاح بدون .webp>-<العرض>.webp` ← `products/42/ab.webp` + 480 = `products/42/ab-480.webp`.
 * شعارات الماركات (`brands/`) وأي بادئة مش معروفة ما إلها نسخ.
 */

export type VariantKind = "products" | "categories" | "banners";

/** عروض النسخ لكل نوع (بالبكسل، العرض بس — النسبة بتضل متل الأصلية) */
export const VARIANT_WIDTHS = {
  products: [480, 960],
  categories: [480, 960],
  banners: [960, 1600],
} as const satisfies Record<VariantKind, readonly number[]>;

const WEBP = ".webp";

/** أول جزء من المفتاح. `brands/` وأي شي مش معروف ← null */
export function variantKind(key: string): VariantKind | null {
  const prefix = key.slice(0, key.indexOf("/"));
  return prefix === "products" || prefix === "categories" || prefix === "banners" ? prefix : null;
}

/** العروض لهالمفتاح؛ `[]` لشعارات الماركات والبادئات المش معروفة */
export function variantWidths(key: string): readonly number[] {
  const kind = variantKind(key);
  return kind ? VARIANT_WIDTHS[kind] : [];
}

/** `products/42/ab.webp` + 480 ← `products/42/ab-480.webp`. بيرمي خطأ إذا المفتاح مش منتهي بـ .webp */
export function variantKey(key: string, width: number): string {
  if (!key.endsWith(WEBP)) throw new Error(`image key must end with ${WEBP}`);
  return `${key.slice(0, -WEBP.length)}-${width}${WEBP}`;
}

/** كل مفاتيح نسخ الصورة الأصلية (للحذف، ولـ cron الـ #5) */
export function variantKeys(key: string): string[] {
  return variantWidths(key).map((width) => variantKey(key, width));
}
