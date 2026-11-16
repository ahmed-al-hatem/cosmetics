---
name: seo-page
description: Use when creating or changing any public storefront page (home, category, product, brand, static pages) — covers rendering mode, metadata, Arabic slugs, JSON-LD, canonical/hreflang, sitemap and revalidation after admin edits.
---

# صفحة عامة جاهزة لـ SEO

كل صفحة عامة بالمتجر لازم تمر على هالخطوات. الهدف: جوجل يشوف HTML كامل من السيرفر، والزائر ما يستنى قاعدة البيانات.

## 1. طريقة العرض
| الصفحة | الطريقة |
|---|---|
| المنتج، التصنيف، الماركة | `generateStaticParams` + ISR (`export const revalidate = 3600`) |
| الرئيسية | ISR (`revalidate = 600`) |
| السلة، الـ checkout، صفحة الطلب، الحساب | dynamic + `robots: { index: false }` |

- ممنوع `"use client"` على مستوى الصفحة. المكونات التفاعلية (زر السلة، اختيار المتغير) بتكون client components صغيرة جوا server page.
- أي شي بيقرأ السلة (عدد، "بالسلة") بيستنى `useCartHydrated()` — الـ HTML الـ static ما فيه شي من localStorage (skill `client-state`).
- البيانات من دوال بـ `src/features/catalog/server/` (مش من المكون مباشرة).

## 2. الـ Metadata
```ts
export async function generateMetadata({ params }): Promise<Metadata> {
  // metaTitle ?? `${name} | اسم المتجر`
  // metaDescription ?? أول 155 حرف من الوصف بدون HTML
  // alternates.canonical: الرابط الأساسي بدون query
  // alternates.languages: { ar: ..., tr: ... } فقط للغات الموجودة ترجمتها
  // openGraph: الصورة الرئيسية 1200×630، type "website" (للمنتج كمان)
}
```
- `notFound()` إذا ما في ترجمة `ar` أو المنتج `status !== "active"`.
- المنتج "غير متوفر" **ما بيرجع 404** — بينعرض مع `availability: OutOfStock`.

## 3. الروابط
- المسارات المترجمة بـ `src/i18n/routing.ts` (`pathnames`): المجلد إنجليزي (`products/[slug]`) والظاهر عربي (`/منتجات/[slug]`). صفحات الوظائف (cart، checkout، order، account، login) ASCII بكل اللغات.
- أي رابط داخلي: `Link`/`redirect` من `@/i18n/navigation` بـ href داخلي (`{ pathname: "/products/[slug]", params: { slug } }`) — ممنوع نص جاهز (ESLint).
- الرابط المطلق (canonical، hreflang، sitemap، JSON-LD `url`): `clientEnv.NEXT_PUBLIC_SITE_URL + getPathname({ locale, href })` من `@/i18n/navigation` — ممنوع تركيب المسار بإيدك.
- كل page/layout تحت `[locale]` بيبلش بـ `await initLocale(params)` (`@/i18n/locale`) — بدونها الصفحة بتصير dynamic.
- الـ slug من `slugifyArabic()` بـ `@/utils/arabic` — حروف عربية وأرقام وشرطات بس.
- تغيير slug منتج: احفظ القديم بجدول redirects (إذا ما موجود، نبّهني قبل ما تضيفه للـ schema).
- صفحات الفلاتر (`?brand=&price=`) canonical للصفحة بدون query.

## 4. JSON-LD
مكون واحد `<JsonLd data={...} />` بـ `src/components/seo/`. لكل صفحة:
- **منتج:** `Product` + `Offer` (`priceCurrency: "TRY"`, السعر من `usdCentsToTry` (`@/utils/money`) بسعر الصرف الحالي، `availability` حسب المتاح = onHand − reserved، `brand`، `image`، `sku`)
- **منتج ومتغيرات:** `AggregateOffer` بـ lowPrice / highPrice
- **تصنيف:** `BreadcrumbList` + `ItemList` لأول 20 منتج
- **الرئيسية:** `Organization` + `LocalBusiness` (الاسم، العنوان، الهاتف، ساعات العمل من `getStoreProfile()` بـ `features/settings/server/settings.ts`) + `WebSite` مع `SearchAction`

## 5. الصور
- `next/image` دايماً، مع `sizes` صحيح (مثلاً `"(max-width: 768px) 50vw, 25vw"` لشبكة المنتجات).
- أول صورة فوق الطي: `priority`.
- `alt` من `productImages.alt.ar`، أو اسم المنتج كبديل.

## 6. بعد تعديل الأدمن
**بيانات مشتركة بين صفحات كتير (الإعدادات، store_profile، سعر الصرف، الكتالوج): cache tags.**
القراءة بـ `unstable_cache(fn, [key], { tags: [tags.X] })` (الأسماء من `@/config/cache-tags`)، والصفحة الـ ISR اللي استدعتها بتورث الـ tag.
الإلغاء: جوا server action ← `updateTag(tags.X)` (الطلب الجاي بيستنى البيانات الجديدة)، وبرا الـ actions (route handler، cron) ← `revalidateTag(tags.X, "max")`.
مثال: `updateStoreProfileAction` ← `updateTag(tags.settings)` بيحدّث كل صفحة فيها فوتر أو `LocalBusiness`.

**صفحة محددة (منتج، تصنيف):** `revalidateLocalePath` من `@/i18n/revalidate` — **ممنوع `revalidatePath` مباشرة** (ESLint).
السبب: `proxy.ts` بيعمل rewrite من الرابط الظاهر (`/منتجات/x`) للمسار الداخلي مع اللغة (`/ar/products/x`)، و Next بيخزّن الصفحة تحت الداخلي؛ `revalidatePath` بالرابط الظاهر أو بدون اللغة ما بيطابق شي وما بيطلع خطأ. الدالة بتاخد المسار الداخلي (أسماء المجلدات، بقيم حقيقية) وبتضيف اللغة لكل لغة مفعّلة.
أي server action بيعدّل منتج أو تصنيف أو ماركة لازم يستدعي:
```ts
revalidateLocalePath(`/products/${slug}`);
revalidateLocalePath(`/${categorySlug}`);   // والتصنيف الأب
revalidateLocalePath("/");                  // إذا المنتج مميز
```
تغيير سعر الصرف = `revalidateAllPages()` لأنه بيغيّر كل الأسعار.
⚠️ أول صفحة ISR بـ slug عربي (جلسة الكتالوج): تأكد بـ `next build && next start` إنه `revalidateLocalePath` فعلاً بيجدّد الصفحة (الـ slug العربي ممكن يتخزّن مشفّر `%D8…` أو لا) — وثبّت النتيجة باختبار أو بتعليق بـ `revalidate.ts`.

## 7. Sitemap
الروابط من `getPathname` (القسم 3). `src/app/sitemap.ts` بيشمل: المنتجات النشطة، التصنيفات النشطة، الماركات، الصفحات الثابتة — مع `lastModified` من `updatedAt`.

## Checklist
- [ ] `view-source` بيبين الاسم والسعر والوصف (مش بس skeleton)
- [ ] JSON-LD صالح (انسخه لـ validator.schema.org)
- [ ] title ≤ 60 حرف، description ≤ 155
- [ ] الصفحة موجودة بالـ sitemap
- [ ] canonical صحيح
- [ ] `pnpm build`: الصفحة ● (SSG/ISR) مش ƒ
