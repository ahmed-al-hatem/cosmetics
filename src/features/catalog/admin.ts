import { slugifyArabic } from "@/utils/arabic";

/**
 * المنتجات باللوحة (`/admin/products`) — منطق نقي: تبويبات القائمة وفلاتر الرابط، حدود الفورم،
 * تاريخ الانتهاء (MM/YYYY) والـ slug. الفلاتر بالـ URL (`?tab=&q=&page=`) حتى الأدمنين يتشاركوا الرابط.
 */

export const ADMIN_PRODUCTS_PAGE_SIZE = 25;

/** `all` = كل شي غير المؤرشف (المؤرشف بتبويبه). `low` = متغير فعّال واحد على الأقل بحد التنبيه أو نافد */
export const ADMIN_PRODUCT_TABS = ["all", "active", "draft", "low", "archived"] as const;
export type AdminProductTab = (typeof ADMIN_PRODUCT_TABS)[number];

export type AdminProductsQuery = { tab: AdminProductTab; q: string; page: number };

type RawParams = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

/** searchParams ← فلاتر صالحة. أي قيمة غريبة ← الافتراضي */
export function parseAdminProductsQuery(params: RawParams): AdminProductsQuery {
  const tab = first(params.tab);
  const page = Number(first(params.page));
  return {
    tab: (ADMIN_PRODUCT_TABS as readonly string[]).includes(tab) ? (tab as AdminProductTab) : "all",
    q: first(params.q).trim().slice(0, 100),
    page: Number.isInteger(page) && page > 0 ? page : 1,
  };
}

/** الفلاتر ← query للرابط، بدون القيم الافتراضية */
export function adminProductsHref(query: Partial<AdminProductsQuery>): Record<string, string> {
  const out: Record<string, string> = {};
  if (query.tab && query.tab !== "all") out.tab = query.tab;
  if (query.q) out.q = query.q;
  if (query.page && query.page > 1) out.page = String(query.page);
  return out;
}

/** لون شارة الحالة — أزواج DESIGN.md §2 */
export const PRODUCT_STATUS_TONE = {
  active: "bg-accent text-primary-hover",
  draft: "bg-warning text-warning-foreground",
  archived: "bg-disabled text-foreground-soft",
} as const;

/* ───────────────────────── الفورم ───────────────────────── */

/** صور المنتج (canvas: «x / 6») — الأولى هي الرئيسية */
export const PRODUCT_MAX_IMAGES = 6;
/** أحجام المنتج الواحد */
export const PRODUCT_MAX_VARIANTS = 20;
/** أقصى كمية بخانة المخزون بالفورم */
export const PRODUCT_MAX_STOCK = 100_000;

/** مفتاح صورة على الـ bucket العام: `products/<id>/<uuid>.webp`، أو `products/new/…` قبل أول حفظ */
export const PRODUCT_IMAGE_KEY_RE =
  /^products\/(new|\d+)\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$/;

/** الصورة تابعة لهالمنتج (أو رُفعت قبل أول حفظ) — ما منقبل مفتاح منتج تاني */
export function isOwnImageKey(key: string, productId: number | null): boolean {
  const match = PRODUCT_IMAGE_KEY_RE.exec(key);
  return !!match && (match[1] === "new" || match[1] === String(productId));
}

/**
 * تاريخ الانتهاء كما على العبوة (`05/2027`، `5/2027`، أو `2027-05`) ← آخر يوم بالشهر `2027-05-31`
 * (المنتج صالح لآخر الشهر). null ← صيغة غلط.
 */
export function parseExpiryMonth(text: string): string | null {
  const t = text.trim();
  const slash = /^(\d{1,2})\s*\/\s*(\d{4})$/.exec(t);
  const iso = /^(\d{4})-(\d{1,2})$/.exec(t);
  if (!slash && !iso) return null;
  const month = Number(slash ? slash[1] : iso![2]);
  const year = Number(slash ? slash[2] : iso![1]);
  if (month < 1 || month > 12 || year < 2000 || year > 2100) return null;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${year}-${String(month).padStart(2, "0")}-${lastDay}`;
}

/** `2027-05-31` ← `05/2027` */
export function formatExpiryMonth(date: string): string {
  const [year, month] = date.split("-");
  return `${month}/${year}`;
}

/** طول الـ slug الأقصى — رابط بيتقرا وما بيقصّ بنتائج البحث */
const SLUG_MAX = 80;

/** الـ slug الأساسي من الاسم (`سيروم فيتامين سي 30 مل` ← `سيروم-فيتامين-سي-30-مل`) */
export function productSlugBase(name: string): string {
  const slug = slugifyArabic(name).slice(0, SLUG_MAX).replace(/-+$/, "");
  return slug || "product";
}

/** أول slug مش مأخوذ: `x`، `x-2`، `x-3`… */
export function uniqueSlug(base: string, taken: ReadonlySet<string>): string {
  if (!taken.has(base)) return base;
  for (let n = 2; ; n++) {
    const candidate = `${base}-${n}`;
    if (!taken.has(candidate)) return candidate;
  }
}
