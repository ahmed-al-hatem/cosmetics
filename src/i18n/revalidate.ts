import { revalidatePath } from "next/cache";
import { routing } from "./routing";

/**
 * المكان الوحيد اللي بيستدعي `revalidatePath` (ESLint بيمنعه برا هالملف).
 *
 * ليش: `proxy.ts` (next-intl) بيعمل rewrite من الرابط الظاهر (`/منتجات/x`، `/cart`) للمسار
 * الداخلي مع اللغة (`/ar/products/x`، `/ar/cart`)، و Next بيخزّن الصفحة تحت المسار الداخلي.
 * فـ `revalidatePath("/products/x")` أو الرابط العربي ما بيطابقوا شي — بدون أي خطأ، والصفحة بتضل قديمة.
 */

/**
 * إعادة توليد صفحة محددة بكل اللغات المفعّلة.
 * `path` = المسار الداخلي (أسماء المجلدات بـ app/ بدون `[locale]` والـ route groups) بقيم حقيقية:
 * `/products/${slug}`، `/${categorySlug}`، `/order/${token}`، `/` — مش الرابط المترجم.
 *
 * slug عربي: مرّره كما هو (غير مشفّر). مثبت بجلسة 6.1 تحت `next build && next start` (Next 16.4.6):
 * تغيير اسم تصنيف بالـ DB ← `/عناية-بالبشرة` بتضل HIT بالقديم؛ `revalidateLocalePath("/عناية-بالبشرة")`
 * ← الطلب الجاي MISS بالاسم الجديد (والـ `unstable_cache` تبع الصفحة كمان، عبر الـ tags الضمنية للمسار).
 * بيجدّد هالمسار بس: `/عناية-بالبشرة/سيروم` بقيت HIT بالقديم — الـ action بيجدّد كل صفحة بتعرض التغيير.
 */
export function revalidateLocalePath(path: `/${string}`): void {
  for (const locale of routing.locales) {
    revalidatePath(path === "/" ? `/${locale}` : `/${locale}${path}`);
  }
}

/** كل الصفحات (مثلاً سعر صرف جديد بيغيّر كل الأسعار) — الـ root layout وكل شي تحته */
export function revalidateAllPages(): void {
  revalidatePath("/", "layout");
}
