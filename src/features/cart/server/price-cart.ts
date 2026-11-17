import "server-only";
import { asc, inArray } from "drizzle-orm";
import { db } from "@/db";
import { productImages } from "@/db/schema";
import { CART_MAX_QUANTITY } from "@/features/cart/constants";
import type { CartItem } from "@/features/cart/schemas";
import { quoteCartShipping } from "@/features/checkout/shipping";
import {
  desiLines,
  loadPricedLines,
  mergeItems,
  OrderError,
  provinceZoneId,
  quoteShipping,
  type OutOfStockLine,
} from "@/features/orders/server/pricing";
import {
  getCurrentRate,
  getSettings,
  NoExchangeRateError,
} from "@/features/settings/server/settings";
import { publicUrl } from "@/lib/storage";
import { usdCentsToTry } from "@/utils/money";

export type PricedCartLine = {
  variantId: number;
  name: string;
  label: string | null;
  /** slug المنتج (رابط صفحته) */
  slug: string;
  /** صورة المتغير إذا إله، وإلا الرئيسية للمنتج */
  image: { url: string; alt: string } | null;
  quantity: number;
  /** أقصى كمية للسطر: المتاح، بحد CART_MAX_QUANTITY */
  maxQuantity: number;
  unitPriceTry: number;
  lineTotalTry: number;
  unitPriceUsdCents: number;
  lineUsdCents: number;
};

export type PricedCartShipping = {
  free: boolean;
  /** الباقي للشحن المجاني — null بدون حد، 0 لما `free` */
  remainingTry: number | null;
  remainingUsdCents: number | null;
  /** 0–100 لشريط التقدم، null بدون حد */
  progressPercent: number | null;
  /**
   * الأجرة: 0 مجاني، الثابتة بوضع `flat`، null = حسب الولاية بالـ checkout.
   * مع `provinceId`: أجرة الولاية بنفس حساب createOrder (quoteShipping)، null لما `unavailable`.
   */
  feeTry: number | null;
  feeUsdCents: number | null;
  /** مع `provinceId` بس: ما في توصيل لهالولاية (ما في منطقة أو شريحة) — createOrder بيرفض */
  unavailable: boolean;
};

export type PricedCart = {
  lines: PricedCartLine[];
  subtotalTry: number;
  /** للعرض بالدولار بس — الطلب نفسه دايماً بالليرة */
  subtotalUsdCents: number;
  shipping: PricedCartShipping;
  /** المجموع + الأجرة إذا معروفة (وإلا المجموع بس — الأجرة بتنضاف بالـ checkout) */
  totalTry: number;
  totalUsdCents: number;
  /** محذوف، مؤرشف أو غير فعّال — مش بـ lines */
  unavailable: number[];
  /** الكمية أكبر من المتاح — السطر متسعّر بالمتاح (وإذا المتاح 0 مش بـ lines) */
  reduced: OutOfStockLine[];
};

/** صورة لكل متغير: صورته الخاصة إذا موجودة، وإلا أول صورة للمنتج (sortOrder ثم id) */
async function loadLineImages(lines: { variantId: number; productId: number; name: string }[]) {
  const productIds = [...new Set(lines.map((l) => l.productId))];
  if (!productIds.length) return new Map<number, PricedCartLine["image"]>();
  const rows = await db
    .select({
      productId: productImages.productId,
      variantId: productImages.variantId,
      storageKey: productImages.storageKey,
      alt: productImages.alt,
    })
    .from(productImages)
    .where(inArray(productImages.productId, productIds))
    .orderBy(asc(productImages.sortOrder), asc(productImages.id));

  const out = new Map<number, PricedCartLine["image"]>();
  for (const line of lines) {
    const own = rows.find((r) => r.productId === line.productId && r.variantId === line.variantId);
    const main = own ?? rows.find((r) => r.productId === line.productId);
    out.set(
      line.variantId,
      main ? { url: publicUrl(main.storageKey), alt: main.alt?.ar || line.name } : null,
    );
  }
  return out;
}

/**
 * الباقي للمجاني بالليرة = حد الشريط بالليرة (getFreeShippingThresholdTry) − المجموع بالليرة، حتى
 * الزبون يشوف حساباً متطابقاً (3,000 − 800 = 2,200). القرار نفسه بالدولار (`free`)؛ إذا الليرة
 * وصلت والدولار لسا تحت الحد (تقريب كل قطعة للأعلى) ← أقل شي 1.
 */
function remainingTry(
  quote: { free: boolean; freeThresholdUsdCents: number | null },
  subtotalTry: number,
  rate: string,
): number | null {
  if (quote.freeThresholdUsdCents == null) return null;
  if (quote.free) return 0;
  return Math.max(1, usdCentsToTry(quote.freeThresholdUsdCents, rate) - subtotalTry);
}

/**
 * تسعير السلة بنفس منطق createOrder (loadPricedLines) وبسعر الصرف الحالي، بدون قفل.
 * قراءة فقط: ما بيحجز شي، فالسعر والتوفر ممكن يتغيروا قبل الطلب.
 * الشحن بدون `provinceId` تقديري قبل الولاية (quoteCartShipping)؛ معها (الـ checkout) أجرة
 * الولاية بـ quoteShipping — نفس حساب createOrder، فالأجرة الظاهرة = المخزّنة.
 */
export async function priceCart(
  items: CartItem[],
  { provinceId }: { provinceId?: number } = {},
): Promise<PricedCart> {
  let rate: string;
  try {
    rate = await getCurrentRate();
  } catch (e) {
    if (e instanceof NoExchangeRateError) throw new OrderError("NO_EXCHANGE_RATE");
    throw e;
  }

  const [{ lines, unavailable, outOfStock }, settings] = await Promise.all([
    loadPricedLines(db, mergeItems(items), { rate, lock: false }),
    getSettings(),
  ]);
  const reducedTo = new Map(outOfStock.map((o) => [o.variantId, Math.max(o.available, 0)]));
  const images = await loadLineImages(
    lines.map((l) => ({ variantId: l.r.variantId, productId: l.r.productId, name: l.r.name })),
  );

  const priced: PricedCartLine[] = [];
  /** البنود بالكمية المسعّرة (المخفّضة إذا لزم) — لحساب الشحن */
  const shipped: { r: (typeof lines)[number]["r"]; quantity: number }[] = [];
  for (const l of lines) {
    const quantity = reducedTo.get(l.r.variantId) ?? l.quantity;
    if (quantity === 0) continue;
    shipped.push({ r: l.r, quantity });
    const available = l.r.stockOnHand - l.r.stockReserved;
    // سعر القطعة المقرّب من loadPricedLines، مضروب بالكمية (المخفّضة إذا لزم)
    priced.push({
      variantId: l.r.variantId,
      name: l.r.name,
      label: l.r.optionLabel?.ar ?? null,
      slug: l.r.slug,
      image: images.get(l.r.variantId) ?? null,
      quantity,
      maxQuantity: Math.max(quantity, Math.min(available, CART_MAX_QUANTITY)),
      unitPriceTry: l.unitPriceTry,
      lineTotalTry: l.unitPriceTry * quantity,
      unitPriceUsdCents: l.r.priceUsdCents,
      lineUsdCents: l.r.priceUsdCents * quantity,
    });
  }

  const subtotalTry = priced.reduce((s, l) => s + l.lineTotalTry, 0);
  const subtotalUsdCents = priced.reduce((s, l) => s + l.lineUsdCents, 0);
  const quote = quoteCartShipping({ subtotalUsdCents, config: settings.shipping });
  // نفس تحويل createOrder: 0 بيضل 0، وغيره usdCentsToTry (تقريب للأعلى)
  const toTry = (cents: number | null) =>
    cents == null ? null : cents === 0 ? 0 : usdCentsToTry(cents, rate);
  let feeUsdCents = quote.feeUsdCents;
  let feeTry = toTry(feeUsdCents);
  let unavailableShipping = false;

  if (provinceId !== undefined && priced.length > 0) {
    // الولاية معروفة (الـ checkout) ← الأجرة النهائية بنفس دالة createOrder
    try {
      const zoneId = await provinceZoneId(db, provinceId);
      if (zoneId === undefined) {
        throw new OrderError("SHIPPING_UNAVAILABLE", { reason: "NO_ZONE" });
      }
      const fee = await quoteShipping(db, {
        lines: desiLines(shipped),
        subtotalUsdCents,
        zoneId,
        shipping: settings.shipping,
        rate,
      });
      feeUsdCents = fee.shippingUsdCents;
      feeTry = fee.shippingTry;
    } catch (e) {
      if (!(e instanceof OrderError && e.code === "SHIPPING_UNAVAILABLE")) throw e;
      feeUsdCents = null;
      feeTry = null;
      unavailableShipping = true;
    }
  }

  return {
    lines: priced,
    subtotalTry,
    subtotalUsdCents,
    shipping: {
      free: quote.free,
      remainingTry: remainingTry(quote, subtotalTry, rate),
      remainingUsdCents: quote.remainingUsdCents,
      progressPercent: quote.progressPercent,
      feeTry,
      feeUsdCents,
      unavailable: unavailableShipping,
    },
    totalTry: subtotalTry + (feeTry ?? 0),
    totalUsdCents: subtotalUsdCents + (feeUsdCents ?? 0),
    unavailable,
    reduced: outOfStock,
  };
}
