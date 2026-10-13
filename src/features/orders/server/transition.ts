import "server-only";
import { and, asc, eq, isNotNull, sql } from "drizzle-orm";
import { db, type Tx } from "@/db";
import {
  ORDER_TRANSITIONS,
  orderItems,
  orderStatusHistory,
  orders,
  products,
} from "@/db/schema";
import {
  applyStockMovement,
  lockVariants,
  releaseOrderReservation,
} from "@/features/inventory/server/movements";

/* ───────────────────────── Types ───────────────────────── */

type Order = typeof orders.$inferSelect;
export type OrderStatus = Order["status"];

export type TransitionErrorCode =
  | "ORDER_NOT_FOUND"
  | "INVALID_TRANSITION"
  | "TRACKING_REQUIRED"
  | "CANCEL_REASON_REQUIRED"
  | "PAYMENT_STATUS_REQUIRED"
  | "NOT_AWAITING_PAYMENT"
  | "INVALID_HOURS";

export class TransitionError extends Error {
  constructor(
    public code: TransitionErrorCode,
    public details?: unknown,
  ) {
    super(code);
  }
}

export type TransitionOpts = {
  /** null = النظام */
  actorId: string | null;
  note?: string;
  carrierName?: string;
  trackingNumber?: string;
  cancelReason?: string;
  /** awaiting_payment → new لطلب واتساب: إلزامي — الأدمن بيختار حسب الاتفاق مع الزبون */
  paymentStatus?: "verified" | "collect_on_delivery";
  /** للمرتجع فقط — false = منتجات مفتوحة ما بترجع للرف (الافتراضي true) */
  restock?: boolean;
};

const UNSELLABLE_RETURN_NOTE = "مرتجع غير قابل للبيع";

/* ───────────────────────── Main ───────────────────────── */

/**
 * تغيير حالة طلب — القفل، التحقق، المخزون، والسجل كلها بـ transaction وحدة.
 * التحقق من ORDER_TRANSITIONS بيصير بعد القفل: لو طلبين متزامنين،
 * التاني بيشوف الحالة الجديدة وبينرفض.
 */
export async function transitionOrder(
  orderId: string,
  toStatus: OrderStatus,
  opts: TransitionOpts,
): Promise<Order> {
  return db.transaction((tx) => transitionOrderTx(tx, orderId, toStatus, opts));
}

/** نفس transitionOrder جوّا transaction موجودة (مثلاً قبول إشعار الحوالة مع تحديث الإشعار) */
export async function transitionOrderTx(
  tx: Tx,
  orderId: string,
  toStatus: OrderStatus,
  opts: TransitionOpts,
): Promise<Order> {
  const order = await lockOrder(tx, orderId);
  const from = order.status;

  if (!ORDER_TRANSITIONS[from].includes(toStatus)) {
    throw new TransitionError("INVALID_TRANSITION", { from, to: toStatus });
  }

  const carrierName = opts.carrierName?.trim();
  const trackingNumber = opts.trackingNumber?.trim();
  const cancelReason = opts.cancelReason?.trim();
  if (toStatus === "shipped" && (!carrierName || !trackingNumber)) {
    throw new TransitionError("TRACKING_REQUIRED");
  }
  if (toStatus === "cancelled" && !cancelReason) {
    throw new TransitionError("CANCEL_REASON_REQUIRED");
  }
  if (
    toStatus === "new" &&
    order.paymentMethod === "whatsapp" &&
    opts.paymentStatus !== "verified" &&
    opts.paymentStatus !== "collect_on_delivery"
  ) {
    throw new TransitionError("PAYMENT_STATUS_REQUIRED");
  }

  const now = new Date();
  const patch: Partial<typeof orders.$inferInsert> = { status: toStatus };

  switch (toStatus) {
    case "new":
      // تأكيد الطلب — COD ما بيمر من awaiting_payment أصلاً
      if (order.paymentMethod === "bank_transfer") patch.paymentStatus = "verified";
      if (order.paymentMethod === "whatsapp") patch.paymentStatus = opts.paymentStatus;
      patch.paymentDueAt = null;
      break;

    case "shipped": {
      const items = await lockedItems(tx, orderId);
      for (const item of items) {
        await applyStockMovement(tx, {
          variantId: item.variantId,
          type: "order_shipped",
          onHandDelta: -item.quantity,
          reservedDelta: -item.quantity,
          orderId,
          createdBy: opts.actorId,
          note: `طلب #${order.orderNumber}`,
        });
      }
      patch.carrierName = carrierName;
      patch.trackingNumber = trackingNumber;
      patch.shippedAt = now;
      break;
    }

    case "delivered":
      await adjustSalesCount(tx, orderId, +1);
      patch.deliveredAt = now;
      break;

    case "cancelled":
      await releaseOrderReservation(tx, orderId, opts.actorId, cancelReason!);
      patch.cancelledAt = now;
      patch.cancelReason = cancelReason;
      break;

    case "returned": {
      const restock = opts.restock ?? true;
      // الأكثر طلباً بيحسب المسلَّم بس — مرتجع من shipped ما انحسب أصلاً
      if (from === "delivered") await adjustSalesCount(tx, orderId, -1);
      const items = await lockedItems(tx, orderId);
      for (const item of items) {
        await applyStockMovement(tx, {
          variantId: item.variantId,
          type: "order_returned",
          onHandDelta: restock ? item.quantity : 0,
          orderId,
          createdBy: opts.actorId,
          note: restock ? `طلب #${order.orderNumber}` : UNSELLABLE_RETURN_NOTE,
        });
      }
      break;
    }
  }

  const [updated] = await tx.update(orders).set(patch).where(eq(orders.id, orderId)).returning();

  await tx.insert(orderStatusHistory).values({
    orderId,
    fromStatus: from,
    toStatus,
    changedBy: opts.actorId,
    source: opts.actorId ? "admin" : "system",
    note: opts.note ?? (toStatus === "cancelled" ? cancelReason : null),
  });

  return updated;
}

/**
 * تمديد مهلة الدفع لطلب awaiting_payment: المهلة الجديدة = الآن + hours.
 * hours = null → إيقاف الإلغاء التلقائي.
 */
export async function extendPaymentDue(
  orderId: string,
  hours: number | null,
  actorId: string | null,
): Promise<Order> {
  if (hours !== null && (!Number.isInteger(hours) || hours <= 0)) {
    throw new TransitionError("INVALID_HOURS", { hours });
  }

  return db.transaction(async (tx) => {
    const order = await lockOrder(tx, orderId);
    if (order.status !== "awaiting_payment") {
      throw new TransitionError("NOT_AWAITING_PAYMENT", { status: order.status });
    }

    const paymentDueAt = hours === null ? null : new Date(Date.now() + hours * 3_600_000);
    const [updated] = await tx
      .update(orders)
      .set({ paymentDueAt })
      .where(eq(orders.id, orderId))
      .returning();

    await tx.insert(orderStatusHistory).values({
      orderId,
      fromStatus: order.status,
      toStatus: order.status,
      changedBy: actorId,
      source: actorId ? "admin" : "system",
      note: hours === null ? "إيقاف الإلغاء التلقائي" : `تمديد مهلة الدفع ${hours} ساعة`,
    });

    return updated;
  });
}

/* ───────────────────────── Helpers ───────────────────────── */

export async function lockOrder(tx: Tx, orderId: string): Promise<Order> {
  const [order] = await tx.select().from(orders).where(eq(orders.id, orderId)).for("update");
  if (!order) throw new TransitionError("ORDER_NOT_FOUND");
  return order;
}

/** salesCount ± كميات الطلب (مجمّعة حسب المنتج)، بدون ما ينزل تحت الصفر */
async function adjustSalesCount(tx: Tx, orderId: string, sign: 1 | -1) {
  const sold = await tx
    .select({ productId: orderItems.productId, qty: sql<number>`sum(${orderItems.quantity})::int` })
    .from(orderItems)
    .where(and(eq(orderItems.orderId, orderId), isNotNull(orderItems.productId)))
    .groupBy(orderItems.productId)
    .orderBy(asc(orderItems.productId));
  for (const s of sold) {
    await tx
      .update(products)
      .set({ salesCount: sql`greatest(${products.salesCount} + ${sign * s.qty}, 0)` })
      .where(eq(products.id, s.productId!));
  }
}

/** بنود الطلب (بمتغير موجود) مع قفل المتغيرات بترتيب id تصاعدي */
async function lockedItems(tx: Tx, orderId: string) {
  const items = await tx
    .select({ variantId: orderItems.variantId, quantity: orderItems.quantity })
    .from(orderItems)
    .where(and(eq(orderItems.orderId, orderId), isNotNull(orderItems.variantId)))
    .orderBy(asc(orderItems.variantId));
  const rows = items.map((i) => ({ variantId: i.variantId!, quantity: i.quantity }));
  await lockVariants(
    tx,
    rows.map((r) => r.variantId),
  );
  return rows;
}
