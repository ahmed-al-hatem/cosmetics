/**
 * قائمة المنتجات (نقي — السيرفر والكلاينت). صفحة التصنيف ● (ISR): السيرفر بيبعت كل منتجات
 * التصنيف مسعّرة، والترتيب و"المتوفر فقط" والصفحات بتنحسب هون بالمتصفح من الـ URL (nuqs).
 * ~500 منتج بالمتجر كله، فالحمل صغير، وما في `searchParams` بالسيرفر (كانت رح تخلي الصفحة ƒ).
 */

export const LIST_SORTS = ["new", "price-asc", "price-desc"] as const;
/** نتائج البحث: "الأقرب" (ترتيب السيرفر بالتشابه) أولاً، والباقي متل القوائم */
export const SEARCH_SORTS = ["relevance", ...LIST_SORTS] as const;
export type ListSort = (typeof SEARCH_SORTS)[number];

export const LIST_PAGE_SIZE = 24;

export type ListProduct = {
  id: number;
  slug: string;
  name: string;
  /** اسم التصنيف (المستوى التاني إذا موجود) فوق اسم المنتج بالكرت */
  categoryName: string;
  image: { url: string; alt: string } | null;
  /** أرخص متغير فعّال — الليرة صحيحة دايماً (`usdCentsToTry`) */
  priceTry: number;
  priceUsdCents: number;
  /** السعر قبل الخصم بالدولار — للعرض بـ $ (زر العملة) */
  compareAtUsdCents: number | null;
  compareAtTry: number | null;
  /** خصم مقرّب لأقرب رقم صحيح (من سعر الدولار)، null = ما في خصم */
  discountPercent: number | null;
  /** أكتر من متغير بأسعار مختلفة ← "من …" */
  priceFrom: boolean;
  /** متغير واحد ← الإضافة للسلة من الكرت. أكتر من واحد ← الكرت بيودّي لصفحة المنتج */
  variantId: number | null;
  inStock: boolean;
  /** ms — للترتيب "الأحدث" */
  createdAt: number;
};

export type ListState = { sort: ListSort; inStock: boolean; page: number };

export const DEFAULT_LIST_STATE = {
  sort: "new",
  inStock: false,
  page: 1,
} as const satisfies ListState;
export const DEFAULT_SEARCH_STATE: ListState = { ...DEFAULT_LIST_STATE, sort: "relevance" };

export type ListResult = {
  items: ListProduct[];
  total: number;
  page: number;
  pageCount: number;
};

const COMPARE: Record<ListSort, (a: ListProduct, b: ListProduct) => number> = {
  // ترتيب الإدخال كما هو (`sort` ثابت) — السيرفر رتّب بالتشابه
  relevance: () => 0,
  new: (a, b) => b.createdAt - a.createdAt || b.id - a.id,
  "price-asc": (a, b) => a.priceTry - b.priceTry || b.id - a.id,
  "price-desc": (a, b) => b.priceTry - a.priceTry || b.id - a.id,
};

/** فلترة ← ترتيب ← صفحة. رقم صفحة برا المدى بيتصحّح (رابط قديم بعد ما المنتجات قلّت) */
export function applyListing(
  products: readonly ListProduct[],
  { sort, inStock, page }: ListState,
  pageSize = LIST_PAGE_SIZE,
): ListResult {
  const filtered = inStock ? products.filter((p) => p.inStock) : [...products];
  filtered.sort(COMPARE[sort]);
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const current = Math.min(Math.max(1, Math.trunc(page) || 1), pageCount);
  return {
    items: filtered.slice((current - 1) * pageSize, current * pageSize),
    total: filtered.length,
    page: current,
    pageCount,
  };
}

/** نسبة الخصم المعروضة على العلم: (قبل − بعد) / قبل، مقرّبة. null إذا ما في خصم حقيقي */
export function discountPercent(
  priceUsdCents: number,
  compareAtUsdCents: number | null,
): number | null {
  if (compareAtUsdCents == null || compareAtUsdCents <= priceUsdCents) return null;
  const percent = Math.round(((compareAtUsdCents - priceUsdCents) * 100) / compareAtUsdCents);
  return percent > 0 ? percent : null;
}
