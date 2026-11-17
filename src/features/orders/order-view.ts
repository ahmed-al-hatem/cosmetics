import type { orderStatusEnum, paymentMethodEnum, paymentStatusEnum } from "@/db/schema";

/**
 * منطق عرض صفحة الطلب `/order/[token]` (نقي — بدون DB، فبينختبر لحاله).
 * الصفحة نفسها بتجيب البيانات بـ `loadOrderPage` وبتمرّرها لهون.
 */

type OrderStatus = (typeof orderStatusEnum.enumValues)[number];
type PaymentMethod = (typeof paymentMethodEnum.enumValues)[number];
type PaymentStatus = (typeof paymentStatusEnum.enumValues)[number];

/** مفاتيح النصوص تحت `order.steps` */
export type StepKey =
  | "placed"
  | "awaitingReceipt"
  | "receiptUploaded"
  | "paymentReview"
  | "paymentConfirmed"
  | "awaitingWhatsapp"
  | "confirmed"
  | "prepareAndShip"
  | "preparing"
  | "prepared"
  | "shipped"
  | "delivered";

export type StepState = "done" | "now" | "todo";
export type OrderStep = { key: StepKey; state: StepState; at: Date | null };

export type TimelineInput = {
  status: OrderStatus;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  createdAt: Date;
  shippedAt: Date | null;
  deliveredAt: Date | null;
  /** كل تغيير حالة بالترتيب (من `order_status_history`) */
  history: { toStatus: OrderStatus; at: Date }[];
  /** وقت رفع آخر إشعار (null = ما في) */
  latestReceiptAt: Date | null;
};

/**
 * خطوات شريط الحالة حسب طريقة الدفع والحالة (S-Order، OrderStates).
 * الطلب الملغى أو المرتجع ما إله شريط ← `[]`.
 */
export function buildTimeline(o: TimelineInput): OrderStep[] {
  if (o.status === "cancelled" || o.status === "returned") return [];

  const reachedAt = (status: OrderStatus) =>
    o.history.findLast((h) => h.toStatus === status)?.at ?? null;

  const steps: OrderStep[] = [{ key: "placed", state: "done", at: o.createdAt }];
  const awaiting = o.status === "awaiting_payment";

  if (o.paymentMethod === "bank_transfer") {
    if (awaiting) {
      if (o.paymentStatus === "submitted") {
        steps.push({ key: "receiptUploaded", state: "done", at: o.latestReceiptAt });
        steps.push({ key: "paymentReview", state: "now", at: null });
      } else {
        steps.push({ key: "awaitingReceipt", state: "now", at: null });
        steps.push({ key: "paymentReview", state: "todo", at: null });
      }
    } else {
      steps.push({ key: "paymentConfirmed", state: "done", at: reachedAt("new") });
    }
  } else if (o.paymentMethod === "whatsapp") {
    if (awaiting) steps.push({ key: "awaitingWhatsapp", state: "now", at: null });
    else steps.push({ key: "confirmed", state: "done", at: reachedAt("new") });
  }

  if (awaiting) {
    steps.push({ key: "prepareAndShip", state: "todo", at: null });
    return steps;
  }

  if (o.status === "new" || o.status === "processing") {
    steps.push({ key: "preparing", state: "now", at: null });
    steps.push({ key: "shipped", state: "todo", at: null });
    steps.push({ key: "delivered", state: "todo", at: null });
    return steps;
  }

  const delivered = o.status === "delivered";
  steps.push({ key: "prepared", state: "done", at: reachedAt("processing") });
  steps.push({
    key: "shipped",
    state: delivered ? "done" : "now",
    at: o.shippedAt ?? reachedAt("shipped"),
  });
  steps.push({
    key: "delivered",
    state: delivered ? "now" : "todo",
    at: delivered ? (o.deliveredAt ?? reachedAt("delivered")) : null,
  });
  return steps;
}

/** الوقت الباقي للمهلة بالساعات والدقائق (لتحت). null = خلصت */
export function timeLeft(due: Date, now: Date): { hours: number; minutes: number } | null {
  const minutes = Math.floor((due.getTime() - now.getTime()) / 60_000);
  if (minutes <= 0) return null;
  return { hours: Math.floor(minutes / 60), minutes: minutes % 60 };
}

/** الإلغاء التلقائي (cron) — آخر انتقال لـ cancelled كان من النظام */
export function isExpiredCancellation(
  status: OrderStatus,
  history: { toStatus: OrderStatus; source: string }[],
): boolean {
  if (status !== "cancelled") return false;
  return history.findLast((h) => h.toStatus === "cancelled")?.source === "system";
}

/** رقم الطلب للعرض: "#10482" — بالواجهة دايماً داخل `dir="ltr"` */
export const formatOrderNumber = (n: number) => `#${n}`;
