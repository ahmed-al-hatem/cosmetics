import { locales } from "@/config/site";
import { routing } from "@/i18n/routing";

/**
 * slugs محجوزة للتصنيفات (نقي). `/[category]` بمستوى الجذر، فتصنيف اسمه `cart` أو `منتجات`
 * كان رح يتعارض مع صفحة ثابتة (والمجلد الثابت بيربح، فالتصنيف بيختفي بصمت).
 *
 * القائمة مبنية من `routing.pathnames` (أول segment لكل لغة، مترجم أو لا) — مسار جديد
 * بينحجز لحاله، و `slugs.test.ts` بيتأكد. فوقها: رموز اللغات (prefix `/tr/...`)، `admin`،
 * `api`، وأسماء Next الداخلية. الرفض نفسه بـ Zod عند إنشاء/تعديل تصنيف (جلسة 8.3).
 */

const EXTRA = ["admin", "api", "_next", "_vercel", "sitemap.xml", "robots.txt", "favicon.ico"];

function firstSegment(path: string): string | null {
  const segment = path.split("/").find(Boolean);
  // [slug] / [...rest] = ديناميكي، مش اسم ثابت
  return segment && !segment.startsWith("[") ? segment : null;
}

function pathnameSegments(): string[] {
  return Object.entries(routing.pathnames).flatMap(([internal, localized]) => {
    const all = [
      internal,
      ...(typeof localized === "string" ? [localized] : Object.values(localized)),
    ];
    return all.map(firstSegment).filter((s): s is string => s !== null);
  });
}

const normalize = (slug: string) => slug.normalize("NFC").toLowerCase();

export const RESERVED_SLUGS: ReadonlySet<string> = new Set(
  [...pathnameSegments(), ...locales, ...EXTRA].map(normalize),
);

export function isReservedSlug(slug: string): boolean {
  return RESERVED_SLUGS.has(normalize(slug));
}

/**
 * slug من `params`: Next ممكن يمرّره مشفّر (`%D8%B9…`) حسب طريقة الوصول. الـ slug ما فيه `%`
 * (`slugifyArabic`)، ففك التشفير آمن؛ وقيمة مكسورة بترجع كما هي (← 404 عادي).
 */
export function decodeSlugParam(value: string): string {
  try {
    return decodeURIComponent(value).normalize("NFC");
  } catch {
    return value;
  }
}
