import "server-only";
import { asc } from "drizzle-orm";
import { unstable_cache } from "next/cache";
import { db } from "@/db";
import { districts, provinces } from "@/db/schema";
import { tags } from "@/config/cache-tags";
import { getSettings } from "@/features/settings/server/settings";

export type CheckoutProvince = {
  id: number;
  /** «إسطنبول — İstanbul» (أو الاسم التركي بس إذا ما في عربي) */
  label: string;
  districts: { id: number; name: string }[];
};

export type CheckoutPaymentMethod = {
  method: "bank_transfer" | "whatsapp" | "cod";
  /** مهلة الحجز بالساعات — null = بدون إلغاء تلقائي (والدفع عند الاستلام دايماً null) */
  reservationHours: number | null;
};

export type CheckoutOptions = {
  provinces: CheckoutProvince[];
  paymentMethods: CheckoutPaymentMethod[];
};

const PAYMENT_ORDER = ["bank_transfer", "whatsapp", "cod"] as const;

/**
 * بيانات صفحة الـ checkout الثابتة (●): الولايات بمناطقها (~970 اسم، من الـ seed وما بتتغيّر)،
 * وطرق الدفع المفعّلة بمهلها. مكاشة بـ tag `settings` — تعطيل طريقة بيخفيها من الصفحة.
 */
export const getCheckoutOptions = unstable_cache(
  async (): Promise<CheckoutOptions> => {
    const [provinceRows, districtRows, settings] = await Promise.all([
      db
        .select({ id: provinces.id, name: provinces.name, nameAr: provinces.nameAr })
        .from(provinces),
      db
        .select({ id: districts.id, provinceId: districts.provinceId, name: districts.name })
        .from(districts)
        .orderBy(asc(districts.name)),
      getSettings(),
    ]);

    const byProvince = new Map<number, { id: number; name: string }[]>();
    for (const d of districtRows) {
      const list = byProvince.get(d.provinceId) ?? [];
      list.push({ id: d.id, name: d.name });
      byProvince.set(d.provinceId, list);
    }
    const collator = new Intl.Collator("tr");

    return {
      provinces: provinceRows
        .sort((a, b) => collator.compare(a.name, b.name))
        .map((p) => ({
          id: p.id,
          label: p.nameAr ? `${p.nameAr} — ${p.name}` : p.name,
          districts: (byProvince.get(p.id) ?? []).sort((a, b) => collator.compare(a.name, b.name)),
        })),
      paymentMethods: PAYMENT_ORDER.filter((m) => settings.payment_methods[m]).map((method) => ({
        method,
        reservationHours: method === "cod" ? null : (settings.reservation_windows[method] ?? null),
      })),
    };
  },
  ["checkout-options"],
  { tags: [tags.settings] },
);
