import "server-only";
import { desc } from "drizzle-orm";
import { unstable_cache } from "next/cache";
import { db, type Executor } from "@/db";
import { exchangeRates, settings, type StoreProfile, type StoreSettings } from "@/db/schema";
import { tags } from "@/config/cache-tags";
import { usdCentsToTry } from "@/utils/money";

export const DEFAULT_SETTINGS: StoreSettings = {
  payment_methods: { bank_transfer: true, whatsapp: true, cod: false },
  reservation_windows: { bank_transfer: 48, whatsapp: 48 },
  store_whatsapp: "",
  telegram: { chatId: "" },
  shipping: { mode: "table", freeShippingThresholdUsdCents: null, defaultDesi: 1 },
  inventory: { defaultLowStockThreshold: 3, expiryWarningDays: 60 },
  currency: { defaultForTurkey: "TRY", defaultOther: "USD" },
  // قيم مؤقتة لحد ما تنعبّى من لوحة الإعدادات (أو updateStoreProfileAction)
  store_profile: {
    name: { ar: "" },
    phone: "",
    whatsapp: "",
    email: "",
    address: { ar: "" },
    workingHours: { ar: "" },
    social: {},
    footerText: { ar: "" },
  },
};

/** يدمج القيم المحفوظة فوق الافتراضية (دمج سطحي للكائنات) */
export async function getSettings(executor: Executor = db): Promise<StoreSettings> {
  const rows = await executor.select().from(settings);
  const out: Record<string, unknown> = structuredClone(DEFAULT_SETTINGS);

  for (const row of rows) {
    const base = out[row.key];
    out[row.key] =
      base && typeof base === "object" && row.value && typeof row.value === "object"
        ? { ...base, ...(row.value as object) }
        : row.value;
  }
  return out as StoreSettings;
}

/**
 * بيانات المتجر للواجهة — مكاشة بـ tag `settings`. أي action بيعدّل الإعدادات بيعمل
 * updateTag(tags.settings)، وبرا الـ actions revalidateTag(tags.settings, "max").
 */
export const getStoreProfile = unstable_cache(
  async (): Promise<StoreProfile> => (await getSettings()).store_profile,
  ["store-profile"],
  { tags: [tags.settings] },
);

/**
 * حد الشحن المجاني بالليرة لشريط الشحن (أعلى كل صفحة بالمتجر) — بسعر الصرف الساري.
 * null = ما في حد (أو ما في سعر صرف بعد). مكاش بـ tags `settings` + `exchange-rate`.
 */
export const getFreeShippingThresholdTry = unstable_cache(
  async (): Promise<number | null> => {
    const threshold = (await getSettings()).shipping.freeShippingThresholdUsdCents;
    if (threshold == null) return null;
    try {
      return usdCentsToTry(threshold, await getCurrentRate());
    } catch (e) {
      if (e instanceof NoExchangeRateError) return null;
      throw e;
    }
  },
  ["free-shipping-threshold-try"],
  { tags: [tags.settings, tags.exchangeRate] },
);

export class NoExchangeRateError extends Error {
  constructor() {
    super("NO_EXCHANGE_RATE");
  }
}

/** سعر الصرف الساري = آخر صف. يرجع نص (numeric) مثل "34.2150" */
export async function getCurrentRate(executor: Executor = db): Promise<string> {
  const [row] = await executor
    .select({ usdToTry: exchangeRates.usdToTry })
    .from(exchangeRates)
    .orderBy(desc(exchangeRates.createdAt), desc(exchangeRates.id))
    .limit(1);
  if (!row) throw new NoExchangeRateError();
  return row.usdToTry;
}
