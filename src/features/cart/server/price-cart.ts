import "server-only";
import { db } from "@/db";
import type { CartItem } from "@/features/cart/schemas";
import { OrderError } from "@/features/orders/server/create-order";
import { loadPricedLines, mergeItems, type OutOfStockLine } from "@/features/orders/server/pricing";
import { getCurrentRate, NoExchangeRateError } from "@/features/settings/server/settings";

export type PricedCartLine = {
  variantId: number;
  name: string;
  label: string | null;
  quantity: number;
  unitPriceTry: number;
  lineTotalTry: number;
  unitPriceUsdCents: number;
  lineUsdCents: number;
};

export type PricedCart = {
  lines: PricedCartLine[];
  subtotalTry: number;
  /** للعرض بالدولار بس — الطلب نفسه دايماً بالليرة */
  subtotalUsdCents: number;
  /** محذوف، مؤرشف أو غير فعّال — مش بـ lines */
  unavailable: number[];
  /** الكمية أكبر من المتاح — السطر متسعّر بالمتاح (وإذا المتاح 0 مش بـ lines) */
  reduced: OutOfStockLine[];
};

/**
 * تسعير السلة بنفس منطق createOrder (loadPricedLines) وبسعر الصرف الحالي، بدون قفل.
 * قراءة فقط: ما بيحجز شي، فالسعر والتوفر ممكن يتغيروا قبل الطلب.
 */
export async function priceCart(items: CartItem[]): Promise<PricedCart> {
  let rate: string;
  try {
    rate = await getCurrentRate();
  } catch (e) {
    if (e instanceof NoExchangeRateError) throw new OrderError("NO_EXCHANGE_RATE");
    throw e;
  }

  const { lines, unavailable, outOfStock } = await loadPricedLines(db, mergeItems(items), {
    rate,
    lock: false,
  });
  const reducedTo = new Map(outOfStock.map((o) => [o.variantId, Math.max(o.available, 0)]));

  const priced: PricedCartLine[] = [];
  for (const l of lines) {
    const quantity = reducedTo.get(l.r.variantId) ?? l.quantity;
    if (quantity === 0) continue;
    // سعر القطعة المقرّب من loadPricedLines، مضروب بالكمية (المخفّضة إذا لزم)
    priced.push({
      variantId: l.r.variantId,
      name: l.r.name,
      label: l.r.optionLabel?.ar ?? null,
      quantity,
      unitPriceTry: l.unitPriceTry,
      lineTotalTry: l.unitPriceTry * quantity,
      unitPriceUsdCents: l.r.priceUsdCents,
      lineUsdCents: l.r.priceUsdCents * quantity,
    });
  }

  return {
    lines: priced,
    subtotalTry: priced.reduce((s, l) => s + l.lineTotalTry, 0),
    subtotalUsdCents: priced.reduce((s, l) => s + l.lineUsdCents, 0),
    unavailable,
    reduced: outOfStock,
  };
}
