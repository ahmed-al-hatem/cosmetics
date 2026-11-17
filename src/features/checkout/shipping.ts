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

export type CartShippingQuote = {
  /** حد الشحن المجاني (سنت)، null = ما في حد */
  freeThresholdUsdCents: number | null;
  /** المجموع واصل للحد — نفس مقارنة calcShippingUsdCents */
  free: boolean;
  /** الباقي للشحن المجاني (سنت): 0 لما `free`، null بدون حد */
  remainingUsdCents: number | null;
  /** التقدم نحو الحد 0–100 (للشريط)، null بدون حد */
  progressPercent: number | null;
  /** الأجرة المعروفة بالسلة (سنت): 0 مجاني، الثابتة بوضع `flat`، null = حسب الولاية (بالـ checkout) */
  feeUsdCents: number | null;
};

/**
 * الشحن بالسلة، قبل ما نعرف الولاية: مجاني؟ كم باقي للمجاني؟ والأجرة إذا ثابتة.
 * نفس القواعد تبع calcShippingUsdCents (الحد بالدولار، ثم الوضع)، بدون الجدول لأنه حسب المنطقة.
 */
export function quoteCartShipping(input: {
  subtotalUsdCents: number;
  config: StoreSettings["shipping"];
}): CartShippingQuote {
  const { subtotalUsdCents, config } = input;
  const threshold = config.freeShippingThresholdUsdCents ?? null;
  const free = threshold != null && subtotalUsdCents >= threshold;
  const flat = config.mode === "flat" ? (config.flatRateUsdCents ?? null) : null;

  return {
    freeThresholdUsdCents: threshold,
    free,
    remainingUsdCents: threshold == null ? null : Math.max(0, threshold - subtotalUsdCents),
    progressPercent:
      threshold == null
        ? null
        : threshold <= 0 || free
          ? 100
          : Math.min(99, Math.floor((subtotalUsdCents * 100) / threshold)),
    feeUsdCents: free ? 0 : flat,
  };
}
