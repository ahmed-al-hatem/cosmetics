import "server-only";
import { and, asc, eq, inArray } from "drizzle-orm";
import type { Executor } from "@/db";
import { productTranslations, productVariants, products } from "@/db/schema";
import { usdCentsToTry } from "@/utils/money";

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
