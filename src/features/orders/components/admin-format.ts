import { adminOrderTab, ADMIN_TAB_TONE, DUE_SOON_MS } from "@/features/orders/admin";
import { timeLeft } from "@/features/orders/order-view";
import type { orders } from "@/db/schema";

/**
 * نصوص مشتركة بين قائمة الطلبات وصفحة الطلب باللوحة. بتاخد دوال الترجمة (server أو client)
 * بدل ما تستورد next-intl، حتى تشتغل بالمكانين.
 */

type Order = typeof orders.$inferSelect;
type T = (key: string, values?: Record<string, string | number>) => string;

/** شارة الحالة: النص واللون. واتساب بانتظار الدفع = «بانتظار التأكيد» */
export function statusBadge(
  t: T,
  order: Pick<Order, "status" | "paymentStatus" | "paymentMethod">,
): { label: string; tone: string } {
  const tab = adminOrderTab(order);
  const key = tab === "awaiting" && order.paymentMethod === "whatsapp" ? "awaitingWhatsapp" : tab;
  return { label: t(`admin.status.${key}`), tone: ADMIN_TAB_TONE[tab] };
}

/** «5 ساعات و 20 دقيقة» من مفاتيح `order.left` (نفس صفحة الطلب للزبون) */
export function formatLeft(t: T, due: Date, now: Date): string | null {
  const left = timeLeft(due, now);
  if (!left) return null;
  const hours = t("order.left.hours", { hours: left.hours });
  const minutes = t("order.left.minutes", { minutes: left.minutes });
  return left.hours === 0
    ? minutes
    : left.minutes === 0
      ? hours
      : t("order.left.both", { hours, minutes });
}

/** عمود «مهلة الحجز» بالقائمة */
export function dueCell(
  t: T,
  order: Pick<Order, "status" | "paymentStatus" | "paymentDueAt">,
  now: Date,
): { text: string; urgent: boolean; overdue: boolean } | null {
  if (order.status !== "awaiting_payment") return null;
  if (order.paymentStatus === "submitted")
    return { text: t("admin.orders.due.paused"), urgent: false, overdue: false };
  if (!order.paymentDueAt)
    return { text: t("admin.orders.due.noAuto"), urgent: false, overdue: false };
  const left = formatLeft(t, order.paymentDueAt, now);
  if (!left) return { text: t("admin.orders.due.overdue"), urgent: true, overdue: true };
  return {
    text: left,
    urgent: order.paymentDueAt.getTime() - now.getTime() <= DUE_SOON_MS,
    overdue: false,
  };
}
