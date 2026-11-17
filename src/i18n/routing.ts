import { defineRouting } from "next-intl/routing";
import { defaultLocale, enabledLocales } from "@/config/site";

/**
 * المسارات الداخلية (أسماء المجلدات بـ app/) إنجليزي، والظاهرة حسب اللغة.
 * - صفحات الـ SEO (منتج، تصنيف، ماركة، قانونية): مسار مترجم.
 * - صفحات الوظائف (cart، checkout، order، account، login): ASCII بكل اللغات — noindex أصلاً،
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
    // تتبّع طلب برقمه + الهاتف (تبويب "طلباتي") — الصفحة بجلسة 7.4
    "/track": "/track",
    "/account": "/account",
    "/login": "/login",

    "/privacy": { ar: "/سياسة-الخصوصية", tr: "/gizlilik-politikasi" },
    "/returns": { ar: "/الإرجاع-والاستبدال", tr: "/iade-ve-degisim" },
    "/distance-sales": { ar: "/عقد-البيع-عن-بعد", tr: "/mesafeli-satis-sozlesmesi" },
    "/kvkk": { ar: "/حماية-البيانات-kvkk", tr: "/kvkk" },

    // اللوحة ما بتترجم مساراتها
    "/admin": "/admin",
  },
});

export type AppPathname = keyof typeof routing.pathnames;
