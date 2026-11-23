import "server-only";
import { asc, eq, inArray, notInArray } from "drizzle-orm";
import { db } from "@/db";
import { provinces, shippingRates, shippingZones } from "@/db/schema";
import {
  getCurrentRate,
  getSettings,
  NoExchangeRateError,
} from "@/features/settings/server/settings";
import { usdCentsToInput } from "@/utils/money";
import { ShippingAdminError } from "../errors";
import { tiersToLimits, type ShippingInput } from "../schemas";

/**
 * جدول الشحن باللوحة: المناطق، ولاياتها، والأسعار (شريحة desi × منطقة). `quoteShipping` بيقرا
 * الجدول مباشرة من الـ DB وقت السلة/الـ checkout/الطلب (بدون كاش)، فالتعديل بيطبّق على الطلب
 * الجاي. الطلبات القديمة محفوظ فيها `shippingTry` وما بتتأثر.
 */

export type ShippingPageData = {
  /** الحدود العليا للشرائح (نص للفورم) — الأخيرة مفتوحة */
  limits: string[];
  zones: { id: number; name: string; prices: string[]; provinceIds: number[] }[];
  provinces: { id: number; name: string; nameAr: string | null }[];
  /** وضع الشحن من الإعدادات — `flat` ← الجدول مش مستعمل حالياً */
  mode: "table" | "flat";
  /** سعر الصرف الحالي لمعاينة الليرة؛ null = ما في سعر */
  usdToTry: string | null;
};

export async function loadShippingPage(): Promise<ShippingPageData> {
  const [zoneRows, rateRows, provinceRows, settings, usdToTry] = await Promise.all([
    db
      .select({ id: shippingZones.id, name: shippingZones.name })
      .from(shippingZones)
      .orderBy(asc(shippingZones.sortOrder), asc(shippingZones.id)),
    db.select().from(shippingRates),
    db
      .select({
        id: provinces.id,
        name: provinces.name,
        nameAr: provinces.nameAr,
        zoneId: provinces.shippingZoneId,
      })
      .from(provinces)
      .orderBy(asc(provinces.id)),
    getSettings(),
    getCurrentRate().catch((e) => {
      if (e instanceof NoExchangeRateError) return null;
      throw e;
    }),
  ]);

  // كل المناطق بتشارك الشرائح: اتحاد الحدود العليا من كل الصفوف (بعد الـ seed هي نفسها)
  const maxes = [
    ...new Set(rateRows.flatMap((r) => (r.desiMax == null ? [] : [Number(r.desiMax)]))),
  ].sort((a, b) => a - b);
  const limits = tiersToLimits(maxes.map((m) => ({ desiMax: String(m) })));
  const tierOf = (desiMax: string | null) =>
    desiMax == null ? maxes.length : maxes.indexOf(Number(desiMax));

  return {
    limits,
    zones: zoneRows.map((zone) => {
      const prices = Array<string>(maxes.length + 1).fill("");
      for (const r of rateRows) {
        if (r.zoneId === zone.id) prices[tierOf(r.desiMax)] = usdCentsToInput(r.priceUsdCents);
      }
      return {
        ...zone,
        prices,
        provinceIds: provinceRows.filter((p) => p.zoneId === zone.id).map((p) => p.id),
      };
    }),
    provinces: provinceRows.map(({ id, name, nameAr }) => ({ id, name, nameAr })),
    mode: settings.shipping.mode,
    usdToTry,
  };
}

/**
 * حفظ الجدول كامل بـ transaction وحدة: المناطق (تعديل/إضافة/حذف)، ربط كل الولايات، والأسعار
 * (بتنمسح وبتنكتب من جديد). كل ولاية لازم تكون بمنطقة. ما في `updatedBy` على هالجداول (بدون
 * migration، متل التصنيفات).
 */
export async function saveShipping(input: ShippingInput): Promise<void> {
  await db.transaction(async (tx) => {
    const existing = await tx.select({ id: shippingZones.id }).from(shippingZones).for("update");
    const existingIds = new Set(existing.map((z) => z.id));
    for (const zone of input.zones) {
      if (zone.id !== undefined && !existingIds.has(zone.id)) {
        throw new ShippingAdminError("SHIPPING_ZONE_NOT_FOUND");
      }
    }

    const allProvinces = await tx.select({ id: provinces.id }).from(provinces);
    const assigned = new Set(input.zones.flatMap((z) => z.provinceIds));
    const missing = allProvinces.filter((p) => !assigned.has(p.id)).length;
    if (missing > 0) throw new ShippingAdminError("SHIPPING_PROVINCES_MISSING", { count: missing });

    const keptIds: number[] = [];
    for (const [i, zone] of input.zones.entries()) {
      const sortOrder = (i + 1) * 10;
      let zoneId: number;
      if (zone.id !== undefined) {
        zoneId = zone.id;
        await tx
          .update(shippingZones)
          .set({ name: zone.name, sortOrder })
          .where(eq(shippingZones.id, zoneId));
      } else {
        const [row] = await tx
          .insert(shippingZones)
          .values({ name: zone.name, sortOrder })
          .returning({ id: shippingZones.id });
        zoneId = row!.id;
      }
      keptIds.push(zoneId);
      if (zone.provinceIds.length > 0) {
        await tx
          .update(provinces)
          .set({ shippingZoneId: zoneId })
          .where(inArray(provinces.id, zone.provinceIds));
      }
    }

    // المحذوفة بعد ما ولاياتها انتقلت (الأسعار بتنحذف بالـ cascade)
    await tx.delete(shippingZones).where(notInArray(shippingZones.id, keptIds));

    await tx.delete(shippingRates);
    await tx.insert(shippingRates).values(
      input.zones.flatMap((zone, z) =>
        input.tiers.map((tier, t) => ({
          zoneId: keptIds[z]!,
          desiMin: tier.desiMin,
          desiMax: tier.desiMax,
          priceUsdCents: zone.prices[t]!,
        })),
      ),
    );
  });
}
