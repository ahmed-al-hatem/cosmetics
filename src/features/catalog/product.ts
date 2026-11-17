import { CART_MAX_QUANTITY } from "@/features/cart/constants";

/**
 * صفحة المنتج (نقي — السيرفر والكلاينت): الأنواع، حالة المخزون، حدود الكمية، و JSON-LD.
 * الأسعار محسوبة بالسيرفر بنفس `usdCentsToTry` لكل قطعة (نفس `loadPricedLines`)، فسعر الصفحة
 * = سعر السلة = سعر الطلب بنفس سعر الصرف.
 */

export type StockLevel = "in" | "low" | "out";

export type ProductVariantView = {
  id: number;
  /** null = متغير افتراضي بدون اسم (منتج بدون أحجام) */
  label: string | null;
  sku: string | null;
  priceTry: number;
  priceUsdCents: number;
  compareAtUsdCents: number | null;
  compareAtTry: number | null;
  discountPercent: number | null;
  /** onHand − reserved، وقت توليد الصفحة (ISR) — السلة والطلب بيتحققوا من جديد */
  available: number;
  stock: StockLevel;
};

export type ProductImageView = {
  url: string;
  alt: string;
  width: number | null;
  height: number | null;
  variantId: number | null;
};

export type ProductDetail = {
  id: number;
  slug: string;
  name: string;
  description: string | null;
  usage: string | null;
  ingredients: string | null;
  warnings: string | null;
  metaTitle: string | null;
  metaDescription: string | null;
  brand: string | null;
  /** رابط صفحة الماركة (`/ماركات/<slug>`) */
  brandSlug: string | null;
  category: { id: number; slug: string; name: string };
  /** التصنيف الأب إذا المنتج بتصنيف مستوى تاني */
  parentCategory: { id: number; slug: string; name: string } | null;
  images: ProductImageView[];
  /** الفعّالة بس، بترتيب `sortOrder` */
  variants: ProductVariantView[];
  updatedAt: number;
};

export function stockLevel(available: number, lowThreshold: number): StockLevel {
  if (available <= 0) return "out";
  return available <= lowThreshold ? "low" : "in";
}

/** أول متغير متوفر، وإلا الأول (التصميم: الصفحة بتفتح على خيار ممكن شراؤه) */
export function initialVariantIndex(variants: readonly Pick<ProductVariantView, "available">[]) {
  const i = variants.findIndex((v) => v.available > 0);
  return i < 0 ? 0 : i;
}

/** أقصى كمية لسطر بالسلة: المتوفر، وما بتتجاوز حد السلة */
export function maxLineQuantity(available: number): number {
  return Math.max(0, Math.min(available, CART_MAX_QUANTITY));
}

/**
 * الإضافة من صفحة المنتج: الكمية بالسلة بعد الإضافة، وهل انقصّت للحد.
 * `next === inCart` ← ما في شي يضاف (السطر واصل للحد).
 */
export function planAdd(
  inCart: number,
  requested: number,
  available: number,
): { next: number; capped: boolean } {
  const max = maxLineQuantity(available);
  const wanted = inCart + Math.max(0, Math.trunc(requested));
  return wanted > max
    ? { next: Math.max(inCart, max), capped: true }
    : { next: wanted, capped: false };
}

const IN_STOCK = "https://schema.org/InStock";
const OUT_OF_STOCK = "https://schema.org/OutOfStock";

/**
 * `Product` لـ schema.org (seo-page §4): `Offer` لمتغير واحد، `AggregateOffer` لأكتر.
 * السعر بالليرة (العملة المرجعية للطلب). غير متوفر ← `OutOfStock` (الصفحة 200، مش 404).
 */
export function productJsonLd(
  product: ProductDetail,
  { url, imageUrls }: { url: string; imageUrls: string[] },
): Record<string, unknown> {
  const { variants } = product;
  const availability = (v: ProductVariantView) => (v.available > 0 ? IN_STOCK : OUT_OF_STOCK);
  const offer = (v: ProductVariantView) => ({
    "@type": "Offer",
    url,
    priceCurrency: "TRY",
    price: String(v.priceTry),
    availability: availability(v),
    itemCondition: "https://schema.org/NewCondition",
    ...(v.sku ? { sku: v.sku } : {}),
    ...(v.label ? { name: v.label } : {}),
  });

  const prices = variants.map((v) => v.priceTry);
  const offers =
    variants.length === 1
      ? offer(variants[0])
      : {
          "@type": "AggregateOffer",
          priceCurrency: "TRY",
          lowPrice: String(Math.min(...prices)),
          highPrice: String(Math.max(...prices)),
          offerCount: variants.length,
          availability: variants.some((v) => v.available > 0) ? IN_STOCK : OUT_OF_STOCK,
          offers: variants.map(offer),
        };

  const sku = variants.length === 1 ? variants[0].sku : null;
  return {
    "@type": "Product",
    name: product.name,
    url,
    ...(imageUrls.length ? { image: imageUrls } : {}),
    ...(product.description ? { description: product.description } : {}),
    ...(sku ? { sku } : {}),
    ...(product.brand ? { brand: { "@type": "Brand", name: product.brand } } : {}),
    category: product.category.name,
    offers,
  };
}
