import "@/i18n/zod";
import { z } from "zod";
import { parseUsdCents } from "@/utils/money";

/**
 * جدول الشحن باللوحة (`/admin/settings/shipping`) — نقي، الفورم والسيرفر.
 *
 * الشرائح بتنكتب كحدود عليا بس ("حتى 2 desi"، "حتى 5"…) والأخيرة بلا حد، فما في فجوات ولا
 * تداخل: بداية كل شريحة = نهاية اللي قبلها + 0.01 (desi بخانتين، متل `calcTotalDesi`). كل
 * المناطق إلها نفس الشرائح (سطر بجدول الأسعار)، والسعر بالدولار (سنت) متل باقي اللوحة.
 */

export const MAX_TIERS = 10;
export const MAX_ZONES = 12;

export type DesiTier = { desiMin: string; desiMax: string | null };

/** حدود عليا بأجزاء المئة (200 = 2.00 desi) ← شرائح للـ DB (`numeric(6,2)` كنص) */
export function desiToTiers(limitsHundredths: number[]): DesiTier[] {
  const text = (h: number) => `${Math.floor(h / 100)}.${String(h % 100).padStart(2, "0")}`;
  const tiers: DesiTier[] = [];
  let min = 0;
  for (const max of limitsHundredths) {
    tiers.push({ desiMin: text(min), desiMax: text(max) });
    min = max + 1;
  }
  tiers.push({ desiMin: text(min), desiMax: null });
  return tiers;
}

/** العكس للفورم: الحدود العليا كنص ("5.5") — الشريحة المفتوحة ما إلها حد */
export function tiersToLimits(tiers: { desiMax: string | null }[]): string[] {
  return tiers.flatMap((t) => (t.desiMax == null ? [] : [String(Number(t.desiMax))]));
}

const DESI_TEXT = /^\d{1,4}(?:[.,]\d{1,2})?$/;
const USD_TEXT = /^\d{1,6}(?:[.,]\d{1,2})?$/;

/** "5.5" ← 550 */
function desiHundredths(text: string): number {
  const [whole, frac = ""] = text.trim().replace(",", ".").split(".");
  return Number(whole) * 100 + Number(frac.padEnd(2, "0"));
}

const zoneSchema = z.object({
  /** منطقة موجودة؛ بدونها جديدة */
  id: z.number().int().positive().optional(),
  name: z.string().trim().min(2, { message: "invalid_zone_name" }).max(40),
  /** سعر لكل شريحة بالترتيب (نص دولار) */
  prices: z.array(z.string().trim()),
  provinceIds: z.array(z.number().int().min(1).max(81)),
});

export const shippingFormSchema = z
  .object({
    /** الحدود العليا بالترتيب — شرائح = حدود + 1 */
    limits: z.array(z.object({ value: z.string().trim() })).max(MAX_TIERS - 1),
    zones: z.array(zoneSchema).min(1, { message: "invalid_zones_empty" }).max(MAX_ZONES),
  })
  .superRefine((v, ctx) => {
    let previous = 0;
    v.limits.forEach(({ value }, i) => {
      const path = ["limits", i, "value"];
      if (!DESI_TEXT.test(value)) {
        ctx.addIssue({ code: "custom", path, message: "invalid_desi" });
        return;
      }
      const h = desiHundredths(value);
      if (h <= previous) ctx.addIssue({ code: "custom", path, message: "invalid_desi_order" });
      previous = Math.max(previous, h);
    });

    const tierCount = v.limits.length + 1;
    const names = new Set<string>();
    const seen = new Set<number>();
    v.zones.forEach((zone, z) => {
      const name = zone.name.toLowerCase();
      if (names.has(name)) {
        ctx.addIssue({ code: "custom", path: ["zones", z, "name"], message: "invalid_zone_dup" });
      }
      names.add(name);

      if (zone.prices.length !== tierCount) {
        ctx.addIssue({ code: "custom", path: ["zones", z, "prices"], message: "invalid_required" });
      }
      zone.prices.forEach((price, p) => {
        if (!USD_TEXT.test(price)) {
          ctx.addIssue({
            code: "custom",
            path: ["zones", z, "prices", p],
            message: price === "" ? "invalid_required" : "invalid_usd",
          });
        }
      });

      for (const id of zone.provinceIds) {
        if (seen.has(id)) {
          ctx.addIssue({
            code: "custom",
            path: ["zones", z, "provinceIds"],
            message: "invalid_province_twice",
          });
        }
        seen.add(id);
      }
    });
  })
  .transform((v) => ({
    tiers: desiToTiers(v.limits.map((l) => desiHundredths(l.value))),
    zones: v.zones.map((zone) => ({
      ...(zone.id !== undefined && { id: zone.id }),
      name: zone.name,
      prices: zone.prices.map((p) => parseUsdCents(p) as number),
      provinceIds: zone.provinceIds,
    })),
  }));

export type ShippingFormInput = z.input<typeof shippingFormSchema>;
export type ShippingInput = z.output<typeof shippingFormSchema>;
