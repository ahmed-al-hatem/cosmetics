import type { StoreSettings } from "@/db/schema";

/**
 * حساب الشحن — دوال نقية بدون قاعدة بيانات حتى تنختبر بسهولة.
 * كل المبالغ بالسنت (دولار)، والتحويل لليرة يصير عند المستدعي بسعر الصرف المجمّد.
 */

export type ShippingRate = {
  desiMin: number;
  desiMax: number | null; // null = بلا حد أعلى
  priceUsdCents: number;
};

export class ShippingError extends Error {
  constructor(public code: "NO_ZONE" | "NO_RATE" | "FLAT_RATE_MISSING") {
    super(code);
  }
}

/** مجموع Desi للطلب. المنتج بدون desi ياخد القيمة الافتراضية من الإعدادات */
export function calcTotalDesi(
  lines: { desi: number | null; quantity: number }[],
  defaultDesi: number,
): number {
  const total = lines.reduce((sum, l) => sum + (l.desi ?? defaultDesi) * l.quantity, 0);
  return Math.round(total * 100) / 100;
}

export function calcShippingUsdCents(input: {
  totalDesi: number;
  subtotalUsdCents: number;
  config: StoreSettings["shipping"];
  zoneRates: ShippingRate[];
}): number {
  const { totalDesi, subtotalUsdCents, config, zoneRates } = input;

  const threshold = config.freeShippingThresholdUsdCents;
  if (threshold != null && subtotalUsdCents >= threshold) return 0;

  if (config.mode === "flat") {
    if (config.flatRateUsdCents == null) throw new ShippingError("FLAT_RATE_MISSING");
    return config.flatRateUsdCents;
  }

  const rate = [...zoneRates]
    .sort((a, b) => a.desiMin - b.desiMin)
    .find((r) => totalDesi >= r.desiMin && (r.desiMax == null || totalDesi <= r.desiMax));

  if (!rate) throw new ShippingError("NO_RATE");
  return rate.priceUsdCents;
}
