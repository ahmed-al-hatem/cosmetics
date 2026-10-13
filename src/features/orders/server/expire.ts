import "server-only";
import { and, eq, lte, ne } from "drizzle-orm";
import { db } from "@/db";
import { orderStatusHistory, orders } from "@/db/schema";
import { releaseOrderReservation } from "@/features/inventory/server/movements";

const REASON = "انتهت مهلة الحجز";

/**
 * يلغي الطلبات اللي تجاوزت paymentDueAt وهي لسا awaiting_payment.
 * ⚠️ ما بيلغي طلب العميل فيه رفع إشعار (submitted) وهو بانتظار مراجعة الأدمن —
 *    التأخير هون من عندنا مش من العميل.
 * كل طلب بـ transaction منفصلة: فشل واحد ما بيوقف الباقي.
 */
export async function expireOverdueOrders(now = new Date()) {
  const due = await db
    .select({ id: orders.id })
    .from(orders)
    .where(
      and(
        eq(orders.status, "awaiting_payment"),
        lte(orders.paymentDueAt, now),
        ne(orders.paymentStatus, "submitted"),
      ),
    )
    .limit(100);

  let cancelled = 0;
  const failed: string[] = [];

  for (const { id } of due) {
    try {
      const done = await db.transaction(async (tx) => {
        // إعادة التحقق بعد القفل: ممكن الأدمن أكّد الدفع أو مدد المهلة بهاللحظة
        const [o] = await tx.select().from(orders).where(eq(orders.id, id)).for("update");
        if (
          !o ||
          o.status !== "awaiting_payment" ||
          o.paymentStatus === "submitted" ||
          !o.paymentDueAt ||
          o.paymentDueAt > now
        ) {
          return false;
        }

        await releaseOrderReservation(tx, o.id, null, REASON);

        await tx
          .update(orders)
          .set({ status: "cancelled", cancelledAt: now, cancelReason: REASON })
          .where(eq(orders.id, o.id));

        await tx.insert(orderStatusHistory).values({
          orderId: o.id,
          fromStatus: "awaiting_payment",
          toStatus: "cancelled",
          changedBy: null,
          source: "system",
          note: REASON,
        });
        return true;
      });
      if (done) cancelled++;
    } catch (e) {
      console.error("expire failed", id, e);
      failed.push(id);
    }
  }

  return { checked: due.length, cancelled, failed };
}
