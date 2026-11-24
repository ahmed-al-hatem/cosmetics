import "server-only";
import { and, asc, eq, inArray } from "drizzle-orm";
import type { Executor } from "@/db";
import {
  productTranslations,
  productVariants,
  products,
  provinces,
  shippingRates,
  type StoreSettings,
} from "@/db/schema";
import { calcShippingUsdCents, calcTotalDesi, ShippingError } from "@/features/checkout/shipping";
import type { OrderErrorCode } from "@/features/orders/errors";
import { AppError } from "@/utils/app-error";
import { usdCentsToTry } from "@/utils/money";

export class OrderError extends AppError<OrderErrorCode> {}

/**
 * منطق التسعير المشترك بين createOrder (جوا الـ transaction مع قفل) و priceCart (بدون قفل).
 * نفس القراءة ونفس التقريب، فسعر السلة = سعر الطلب بنفس سعر الصرف.
 */

export type OutOfStockLine = { variantId: number; requested: number; available: number };

/** دمج البنود المكررة لنفس المتغير */
export function mergeItems(items: { variantId: number; quantity: number }[]): Map<number, number> {
  const merged = new Map<number, number>();
  for (const item of items) {
    merged.set(item.variantId, (merged.get(item.variantId) ?? 0) + item.quantity);
  }
  return merged;
}

async function selectVariants(executor: Executor, variantIds: number[], lock: boolean) {
  const query = executor
    .select({
      variantId: productVariants.id,
      productId: products.id,
      sku: productVariants.sku,
      optionLabel: productVariants.optionLabel,
      priceUsdCents: productVariants.priceUsdCents,
      stockOnHand: productVariants.stockOnHand,
      stockReserved: productVariants.stockReserved,
      lowStockThreshold: productVariants.lowStockThreshold,
      variantActive: productVariants.isActive,
      productStatus: products.status,
      desi: products.desi,
      name: productTranslations.name,
      slug: productTranslations.slug,
    })
    .from(productVariants)
    .innerJoin(products, eq(products.id, productVariants.productId))
    .innerJoin(
      productTranslations,
      and(eq(productTranslations.productId, products.id), eq(productTranslations.locale, "ar")),
    )
    .where(inArray(productVariants.id, variantIds))
    // بترتيب ثابت ضد الـ deadlock
    .orderBy(asc(productVariants.id));
  return lock ? query.for("update", { of: productVariants }) : query;
}

export type VariantRow = Awaited<ReturnType<typeof selectVariants>>[number];

export type PricedLine = {
  r: VariantRow;
  quantity: number;
  unitPriceTry: number;
  lineTotalTry: number;
  lineUsdCents: number;
};

/**
 * قراءة المتغيرات (مع `FOR UPDATE` إذا `lock`)، التحقق من التوفر، والتسعير:
 * التقريب لكل قطعة ثم الضرب بالكمية. ما بيرمي — بيرجّع المشاكل والمستدعي بيقرر.
 * `lines` فيها البنود المتاحة بس، بالكمية المطلوبة وبترتيب الـ id.
 */
export async function loadPricedLines(
  executor: Executor,
  merged: Map<number, number>,
  { rate, lock }: { rate: string; lock: boolean },
): Promise<{ lines: PricedLine[]; unavailable: number[]; outOfStock: OutOfStockLine[] }> {
  const variantIds = [...merged.keys()].sort((a, b) => a - b);
  const rows = variantIds.length ? await selectVariants(executor, variantIds, lock) : [];

  // موجود؟ فعّال؟ متوفر؟ — نجمع كل المشاكل مرة وحدة للواجهة
  const byId = new Map(rows.map((r) => [r.variantId, r]));
  const unavailable: number[] = [];
  const outOfStock: OutOfStockLine[] = [];
  const lines: PricedLine[] = [];

  for (const variantId of variantIds) {
    const requested = merged.get(variantId)!;
    const r = byId.get(variantId);
    if (!r || !r.variantActive || r.productStatus !== "active") {
      unavailable.push(variantId);
      continue;
    }
    const available = r.stockOnHand - r.stockReserved;
    if (available < requested) outOfStock.push({ variantId, requested, available });

    const unitPriceTry = usdCentsToTry(r.priceUsdCents, rate);
    lines.push({
      r,
      quantity: requested,
      unitPriceTry,
      lineTotalTry: unitPriceTry * requested,
      lineUsdCents: r.priceUsdCents * requested,
    });
  }

  return { lines, unavailable, outOfStock };
}

export type ShippingQuote = { totalDesi: number; shippingUsdCents: number; shippingTry: number };

/** منطقة الشحن لولاية: `undefined` = الولاية مش موجودة، `null` = موجودة بدون منطقة */
export async function provinceZoneId(
  executor: Executor,
  provinceId: number,
): Promise<number | null | undefined> {
  const [row] = await executor
    .select({ zoneId: provinces.shippingZoneId })
    .from(provinces)
    .where(eq(provinces.id, provinceId));
  return row ? row.zoneId : undefined;
}

/**
 * أجرة الشحن لعنوان معروف — نفس الحساب لـ createOrder (جوا الـ transaction) وتقدير الـ checkout
 * (priceCart مع الولاية)، فالأجرة الظاهرة = المخزّنة بنفس الإعدادات وسعر الصرف.
 * بيرمي `OrderError("SHIPPING_UNAVAILABLE", { reason })`.
 */
export async function quoteShipping(
  executor: Executor,
  input: {
    lines: { desi: number | null; quantity: number }[];
    subtotalUsdCents: number;
    zoneId: number | null;
    shipping: StoreSettings["shipping"];
    rate: string;
  },
): Promise<ShippingQuote> {
  const { lines, subtotalUsdCents, zoneId, shipping, rate } = input;
  const totalDesi = calcTotalDesi(lines, shipping.defaultDesi);

  if (zoneId == null && shipping.mode === "table") {
    throw new OrderError("SHIPPING_UNAVAILABLE", { reason: "NO_ZONE" });
  }
  const zoneRates =
    zoneId == null
      ? []
      : (await executor.select().from(shippingRates).where(eq(shippingRates.zoneId, zoneId))).map(
          (z) => ({
            desiMin: Number(z.desiMin),
            desiMax: z.desiMax == null ? null : Number(z.desiMax),
            priceUsdCents: z.priceUsdCents,
          }),
        );

  let shippingUsdCents: number;
  try {
    shippingUsdCents = calcShippingUsdCents({
      totalDesi,
      subtotalUsdCents,
      config: shipping,
      zoneRates,
    });
  } catch (e) {
    if (e instanceof ShippingError) {
      throw new OrderError("SHIPPING_UNAVAILABLE", { reason: e.code });
    }
    throw e;
  }
  // 0 بيضل 0، وغيره usdCentsToTry (تقريب للأعلى)
  const shippingTry = shippingUsdCents === 0 ? 0 : usdCentsToTry(shippingUsdCents, rate);
  return { totalDesi, shippingUsdCents, shippingTry };
}

/** مدخل quoteShipping من البنود المسعّرة (desi المنتج كرقم) */
export function desiLines(lines: { r: VariantRow; quantity: number }[]) {
  return lines.map((l) => ({
    desi: l.r.desi == null ? null : Number(l.r.desi),
    quantity: l.quantity,
  }));
}
