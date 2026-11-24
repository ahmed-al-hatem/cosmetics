import "server-only";
import { desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { exchangeRates, settings, type StoreSettings } from "@/db/schema";
import type { SettingsInput } from "@/features/settings/schemas";
import { getSettings } from "./settings";

/** القيم المحفوظة من فورم الإعدادات، فوق الموجود (المفاتيح اللي مش بالفورم بتضل متل ما هي) */
export function settingsPatch(
  input: SettingsInput,
  current: StoreSettings,
): Partial<StoreSettings> {
  return {
    store_profile: input.profile,
    shipping: {
      ...current.shipping,
      mode: input.shipping.mode,
      // الأجرة الثابتة بتضل محفوظة بوضع الجدول (الرجوع للثابت ما بيلاقيها فاضية)
      flatRateUsdCents: input.shipping.flatRate ?? current.shipping.flatRateUsdCents,
      freeShippingThresholdUsdCents: input.shipping.freeThreshold,
    },
    payment_methods: {
      bank_transfer: input.payments.bank_transfer,
      whatsapp: input.payments.whatsapp,
      cod: input.payments.cod,
    },
    reservation_windows: {
      bank_transfer: input.payments.bankHours,
      whatsapp: input.payments.whatsappHours,
    },
    telegram: {
      chatId: input.telegram.chatId,
      events: {
        newOrder: input.telegram.newOrder,
        receipt: input.telegram.receipt,
        lowStock: input.telegram.lowStock,
        dueSoon: input.telegram.dueSoon,
      },
    },
    home_banner: input.banner,
  };
}

/**
 * بيحفظ فورم الإعدادات بـ transaction واحد: كل مفتاح صف مع `updatedBy`، وسعر الصرف صف جديد
 * بـ `exchange_rates` بس إذا تغيّر (ما في update — الطلبات القديمة بتضل على سعرها).
 * الصلاحية والتحقق والكاش بالـ action.
 */
export async function saveSettings(
  adminId: string,
  input: SettingsInput,
): Promise<{ rateChanged: boolean; removedImageKey: string | null }> {
  return db.transaction(async (tx) => {
    const current = await getSettings(tx);

    for (const [key, value] of Object.entries(settingsPatch(input, current))) {
      await tx
        .insert(settings)
        .values({ key, value, updatedBy: adminId })
        .onConflictDoUpdate({
          target: settings.key,
          set: { value, updatedBy: adminId, updatedAt: sql`now()` },
        });
    }
    // store_whatsapp اندمج بـ store_profile.whatsapp (جلسة 8.5)
    await tx.delete(settings).where(eq(settings.key, "store_whatsapp"));

    const [last] = await tx
      .select({ usdToTry: exchangeRates.usdToTry })
      .from(exchangeRates)
      .orderBy(desc(exchangeRates.createdAt), desc(exchangeRates.id))
      .limit(1);
    const rateChanged = !last || Number(last.usdToTry).toFixed(4) !== input.rate;
    if (rateChanged) {
      await tx.insert(exchangeRates).values({ usdToTry: input.rate, createdBy: adminId });
    }
    // صورة البانر القديمة (اتبدّلت أو انشالت) ← الـ action بيحذفها من R2 بعد الرد
    const oldKey = current.home_banner.imageKey ?? null;
    const removedImageKey = oldKey && oldKey !== input.banner.imageKey ? oldKey : null;
    return { rateChanged, removedImageKey };
  });
}
