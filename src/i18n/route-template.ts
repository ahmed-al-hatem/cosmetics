import { routing, type AppPathname } from "./routing";

/**
 * أي شكل لمسار المتجر ← قالبه الداخلي (`"/products/[slug]"`).
 *
 * المدخل = المسار الخام من Next (`useRouteTemplate` بـ `@/i18n/use-route-template`): بالمتصفح الرابط الظاهر
 * (`/منتجات/omega-3`، أحياناً مشفّر)، ووقت توليد صفحة ISR المسار الداخلي مع اللغة
 * (`/ar/products/omega-3`). الاثنين لازم يعطوا نفس القالب، وإلا HTML السيرفر بيختلف عن المتصفح
 * (React #418 بصفحة المنتج: «تفاصيل المنتج» بالهيدر على الموبايل).
 *
 * الأولوية للقالب الأكثر أجزاء ثابتة: `/منتجات/x` = `/products/[slug]` مش `/[category]/[subcategory]`.
 * `null` = مسار مش معروف.
 */
export function routeTemplate(pathname: string): AppPathname | null {
  const path = normalize(pathname);
  for (const { template, pattern } of PATTERNS) {
    if (pattern.test(path)) return template;
  }
  return null;
}

function normalize(pathname: string): string {
  let path = pathname;
  try {
    path = decodeURI(pathname);
  } catch {}
  path = path.replace(/\/+$/, "") || "/";
  // بادئة اللغة (المسار الداخلي بالسيرفر ممكن يكون `/ar/products/x`)
  for (const locale of routing.locales) {
    if (path === `/${locale}`) return "/";
    if (path.startsWith(`/${locale}/`)) return path.slice(locale.length + 1);
  }
  return path;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|\\]/g, "\\$&");

const PATTERNS: { template: AppPathname; pattern: RegExp; staticParts: number }[] = (
  Object.entries(routing.pathnames) as [AppPathname, string | Record<string, string>][]
)
  .flatMap(([template, localized]) => {
    const forms = new Set<string>([
      template,
      ...(typeof localized === "string" ? [localized] : Object.values(localized)),
    ]);
    return [...forms].map((form) => {
      const parts = form.split("/").filter(Boolean);
      const source = parts
        .map((part) => (/^\[.+\]$/.test(part) ? "[^/]+" : escape(part)))
        .join("/");
      return {
        template,
        pattern: new RegExp(`^/${source}$`),
        staticParts: parts.filter((p) => !/^\[.+\]$/.test(p)).length,
      };
    });
  })
  // قالب بأجزاء ثابتة أكتر أول؛ ونفس القالب حرفياً (`/[category]`) بيطابق حاله
  .sort((a, b) => b.staticParts - a.staticParts);
