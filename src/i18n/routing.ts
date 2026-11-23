import { defineRouting } from "next-intl/routing";
import { defaultLocale, enabledLocales } from "@/config/site";

/**
 * المسارات الداخلية (أسماء المجلدات بـ app/) إنجليزي، والظاهرة حسب اللغة.
 * - صفحات الـ SEO (منتج، تصنيف، ماركة، قانونية): مسار مترجم.
 * - صفحات الوظائف (cart، checkout، order، account، login، register…): ASCII بكل اللغات — noindex أصلاً،
 *   ورابط تتبع الطلب بينبعت بالواتساب/تيليجرام، والمسار العربي المشفّر (%D8%B7…) بيطلع مريب.
 * - `/[category]`: الـ slug نفسه عربي (`slugifyArabic`)، فالمسار ما بيتترجم.
 *
 * قيم `tr` جاهزة؛ بتتفعّل لما `tr` ينضاف لـ `enabledLocales`.
 */
export const routing = defineRouting({
  locales: enabledLocales,
  defaultLocale,
  localePrefix: "as-needed",
  // اللغة من الرابط بس — مش من الكوكي أو Accept-Language
  localeDetection: false,
  pathnames: {
    "/": "/",
    "/[category]": "/[category]",
    "/[category]/[subcategory]": "/[category]/[subcategory]",
    // كل المنتجات (تبويب "التصنيفات")
    "/products": { ar: "/منتجات", tr: "/urunler" },
    "/products/[slug]": { ar: "/منتجات/[slug]", tr: "/urunler/[slug]" },
    // الماركة: البادئة مترجمة والـ slug لاتيني واحد لكل اللغات (`/ماركات/la-roche-posay`)
    "/brands/[slug]": { ar: "/ماركات/[slug]", tr: "/markalar/[slug]" },
    // نتائج البحث: ASCII و noindex متل صفحات الوظائف (`?q=` بيتغيّر لكل زائر)
    "/search": "/search",

    "/cart": "/cart",
    "/checkout": "/checkout",
    "/order/[token]": "/order/[token]",
    // تتبّع طلب برقمه + الهاتف (تبويب "طلباتي")
    "/track": "/track",
    "/account": "/account",
    "/login": "/login",
    "/register": "/register",
    "/forgot-password": "/forgot-password",
    // هدف رابط الإيميل (Better Auth بيحوّل لهون مع ?token= أو ?error=INVALID_TOKEN)
    "/reset-password": "/reset-password",

    "/privacy": { ar: "/سياسة-الخصوصية", tr: "/gizlilik-politikasi" },
    "/returns": { ar: "/الإرجاع-والاستبدال", tr: "/iade-ve-degisim" },
    "/distance-sales": { ar: "/عقد-البيع-عن-بعد", tr: "/mesafeli-satis-sozlesmesi" },
    "/kvkk": { ar: "/حماية-البيانات-kvkk", tr: "/kvkk" },
    // صفحات المالك من اللوحة (content_pages): بادئة خاصة، فما في تعارض مع slugs التصنيفات
    "/pages/[slug]": { ar: "/صفحات/[slug]", tr: "/sayfalar/[slug]" },

    // اللوحة ما بتترجم مساراتها
    "/admin": "/admin",
    "/admin/orders": "/admin/orders",
    // رقم الطلب (10482) مش الـ uuid — رابط بيتقرا وبينحكى بالتلفون
    "/admin/orders/[number]": "/admin/orders/[number]",
    "/admin/products": "/admin/products",
    "/admin/products/new": "/admin/products/new",
    "/admin/products/import": "/admin/products/import",
    // id المنتج (الـ slug بيتغيّر مع الاسم وهو مسودة)
    "/admin/products/[id]": "/admin/products/[id]",
    "/admin/categories": "/admin/categories",
    "/admin/brands": "/admin/brands",
    "/admin/inventory": "/admin/inventory",
    "/admin/settings": "/admin/settings",
    "/admin/settings/ai": "/admin/settings/ai",
    "/admin/settings/shipping": "/admin/settings/shipping",
    "/admin/pages": "/admin/pages",
    "/admin/pages/new": "/admin/pages/new",
    "/admin/pages/[id]": "/admin/pages/[id]",
  },
});

export type AppPathname = keyof typeof routing.pathnames;
