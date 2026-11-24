import "server-only";
import { and, eq, gt, lte, ne } from "drizzle-orm";
import { db } from "@/db";
import { orders } from "@/db/schema";
import { dueSoonWindow } from "@/features/inventory/low-stock";
import { notifyDueSoon } from "./notify";

/**
 * حجوزات (بانتظار الدفع، بدون إشعار مرفوع) مهلتها بنافذة هالتشغيل للـ cron (`dueSoonWindow`) ←
 * تنبيه تيليجرام. كل طلب بيدخل النافذة مرة وحدة (بدون عمود «انبعت»)؛ تشغيل فات = تنبيه فات.
 * طلب مهلته أقصر من 6 ساعات من أولها ما بينبّه (ما بيمر بالنافذة).
 */
export async function notifyDueSoonOrders(now = new Date()): Promise<number> {
  const { from, to } = dueSoonWindow(now);
  const due = await db
    .select({
      orderNumber: orders.orderNumber,
      customerName: orders.customerName,
      customerPhone: orders.customerPhone,
      totalTry: orders.totalTry,
      paymentMethod: orders.paymentMethod,
      paymentDueAt: orders.paymentDueAt,
    })
    .from(orders)
    .where(
      and(
        eq(orders.status, "awaiting_payment"),
        ne(orders.paymentStatus, "submitted"),
        gt(orders.paymentDueAt, from),
        lte(orders.paymentDueAt, to),
      ),
    )
    .limit(50);

  let sent = 0;
  for (const o of due) {
    try {
      await notifyDueSoon({ ...o, paymentDueAt: o.paymentDueAt! });
      sent++;
    } catch (e) {
      console.error("telegram due soon failed", o.orderNumber, e);
    }
  }
  return sent;
}
