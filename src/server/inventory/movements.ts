import "server-only";
import { asc, eq, inArray, isNotNull, and, sql } from "drizzle-orm";
import type { Tx } from "@/db";
import { orderItems, productVariants, stockMovements, stockMovementTypeEnum } from "@/db/schema";

/**
 * ⭐ الدالة الوحيدة المسموح لها تعدّل المخزون.
 * لازم تنستدعى داخل transaction، وبعد قفل صف المتغير (FOR UPDATE).
 * الـ CHECK constraints بالداتابيز هي خط الدفاع الأخير:
 * لو صار أي خطأ حسابي، الـ transaction كلها بترجع.
 */
export async function applyStockMovement(
  tx: Tx,
  m: {
    variantId: number;
    type: (typeof stockMovementTypeEnum.enumValues)[number];
    onHandDelta?: number;
    reservedDelta?: number;
    orderId?: string | null;
    batchId?: number | null;
    note?: string | null;
    createdBy?: string | null; // null = النظام
  },
) {
  const onHandDelta = m.onHandDelta ?? 0;
  const reservedDelta = m.reservedDelta ?? 0;

  const [after] = await tx
    .update(productVariants)
    .set({
      stockOnHand: sql`${productVariants.stockOnHand} + ${onHandDelta}`,
      stockReserved: sql`${productVariants.stockReserved} + ${reservedDelta}`,
    })
    .where(eq(productVariants.id, m.variantId))
    .returning({
      onHand: productVariants.stockOnHand,
      reserved: productVariants.stockReserved,
    });

  if (!after) throw new Error(`variant ${m.variantId} not found`);

  await tx.insert(stockMovements).values({
    variantId: m.variantId,
    type: m.type,
    onHandDelta,
    reservedDelta,
    onHandAfter: after.onHand,
    reservedAfter: after.reserved,
    orderId: m.orderId ?? null,
    batchId: m.batchId ?? null,
    note: m.note ?? null,
    createdBy: m.createdBy ?? null,
  });

  return after;
}

/** قفل متغيرات بترتيب ثابت (id تصاعدي) لتجنب الـ deadlock بين طلبين متزامنين */
export async function lockVariants(tx: Tx, variantIds: number[]) {
  if (variantIds.length === 0) return;
  await tx
    .select({ id: productVariants.id })
    .from(productVariants)
    .where(inArray(productVariants.id, variantIds))
    .orderBy(asc(productVariants.id))
    .for("update");
}

/**
 * فك حجز كل بنود طلب (إلغاء قبل الشحن).
 * يستخدمها: الإلغاء التلقائي، والإلغاء اليدوي من اللوحة (transition.ts).
 */
export async function releaseOrderReservation(
  tx: Tx,
  orderId: string,
  createdBy: string | null,
  note: string,
) {
  const items = await tx
    .select({ variantId: orderItems.variantId, quantity: orderItems.quantity })
    .from(orderItems)
    .where(and(eq(orderItems.orderId, orderId), isNotNull(orderItems.variantId)))
    .orderBy(asc(orderItems.variantId));

  await lockVariants(
    tx,
    items.map((i) => i.variantId!),
  );

  for (const item of items) {
    await applyStockMovement(tx, {
      variantId: item.variantId!,
      type: "order_released",
      reservedDelta: -item.quantity,
      orderId,
      createdBy,
      note,
    });
  }
}
