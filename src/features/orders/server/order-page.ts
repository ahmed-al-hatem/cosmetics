import "server-only";
import { cache } from "react";
import { and, asc, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { bankAccounts, orderItems, orderStatusHistory, orders, paymentReceipts } from "@/db/schema";
import { getPurchaseInfo } from "@/features/settings/server/settings";
import { carrierTrackingUrl } from "@/features/orders/carriers";
import { buildTimeline, isExpiredCancellation, type OrderStep } from "@/features/orders/order-view";

type Order = typeof orders.$inferSelect;

export type OrderPageBankAccount = {
  id: number;
  bankName: string;
  accountHolder: string;
  iban: string | null;
  accountNumber: string | null;
  instructions: string | null;
};

export type OrderPageData = {
  orderNumber: number;
  status: Order["status"];
  paymentMethod: Order["paymentMethod"];
  paymentStatus: Order["paymentStatus"];
  paymentDueAt: Date | null;
  createdAt: Date;
  subtotalTry: number;
  shippingTry: number;
  discountTry: number;
  totalTry: number;
  items: {
    variantId: number | null;
    name: string;
    label: string | null;
    quantity: number;
    lineTotalTry: number;
  }[];
  steps: OrderStep[];
  /** أُلغي تلقائياً لانتهاء مهلة الحجز (cron) */
  expired: boolean;
  /** آخر إشعار مرفوع — للحالات: قيد المراجعة / مرفوض (سبب الأدمن) */
  latestReceipt: {
    review: "pending" | "approved" | "rejected";
    rejectionReason: string | null;
    mimeType: string;
    sizeBytes: number;
  } | null;
  shipment: { carrierName: string; trackingNumber: string; trackingUrl: string | null } | null;
  /** للحوالة بانتظار الدفع بس (وإلا فاضية) */
  bankAccounts: OrderPageBankAccount[];
  /** واتساب المتجر (E.164)، "" = ما في */
  storeWhatsapp: string;
};

/** نفس شكل `randomBytes(24).toString("base64url")` بـ createOrder — غيره ما بيوصل للـ DB */
const TOKEN_RE = /^[A-Za-z0-9_-]{16,64}$/;

/**
 * صفحة الطلب `/order/[token]` — التوكن هو الصلاحية (بدون تسجيل دخول). بيرجّع بس اللي الصفحة
 * بتعرضه: ما في هاتف ولا عنوان ولا ملاحظات الأدمن، لأن الرابط بينبعت بالواتساب.
 * `cache` (React): generateMetadata والصفحة بيشاركوا نفس القراءة بالطلب الواحد.
 */
export const loadOrderPage = cache(async (token: string): Promise<OrderPageData | null> => {
  if (!TOKEN_RE.test(token)) return null;

  const [order] = await db.select().from(orders).where(eq(orders.trackingToken, token));
  if (!order) return null;

  const needsBank = order.paymentMethod === "bank_transfer" && order.status === "awaiting_payment";

  const [items, history, [receipt], accounts, purchase] = await Promise.all([
    db
      .select({
        variantId: orderItems.variantId,
        name: orderItems.productName,
        label: orderItems.variantLabel,
        quantity: orderItems.quantity,
        lineTotalTry: orderItems.lineTotalTry,
      })
      .from(orderItems)
      .where(eq(orderItems.orderId, order.id))
      .orderBy(asc(orderItems.id)),
    db
      .select({
        toStatus: orderStatusHistory.toStatus,
        source: orderStatusHistory.source,
        at: orderStatusHistory.createdAt,
      })
      .from(orderStatusHistory)
      .where(eq(orderStatusHistory.orderId, order.id))
      .orderBy(asc(orderStatusHistory.createdAt), asc(orderStatusHistory.id)),
    db
      .select({
        review: paymentReceipts.review,
        rejectionReason: paymentReceipts.rejectionReason,
        mimeType: paymentReceipts.mimeType,
        sizeBytes: paymentReceipts.sizeBytes,
        uploadedAt: paymentReceipts.uploadedAt,
      })
      .from(paymentReceipts)
      .where(eq(paymentReceipts.orderId, order.id))
      .orderBy(desc(paymentReceipts.uploadedAt), desc(paymentReceipts.id))
      .limit(1),
    needsBank
      ? db
          .select({
            id: bankAccounts.id,
            bankName: bankAccounts.bankName,
            accountHolder: bankAccounts.accountHolder,
            iban: bankAccounts.iban,
            accountNumber: bankAccounts.accountNumber,
            instructions: bankAccounts.instructions,
          })
          .from(bankAccounts)
          .where(and(eq(bankAccounts.isActive, true), eq(bankAccounts.currency, "TRY")))
          .orderBy(asc(bankAccounts.sortOrder), asc(bankAccounts.id))
      : Promise.resolve([]),
    getPurchaseInfo(),
  ]);

  const steps = buildTimeline({
    status: order.status,
    paymentMethod: order.paymentMethod,
    paymentStatus: order.paymentStatus,
    createdAt: order.createdAt,
    shippedAt: order.shippedAt,
    deliveredAt: order.deliveredAt,
    history,
    latestReceiptAt: receipt?.uploadedAt ?? null,
  });

  return {
    orderNumber: order.orderNumber,
    status: order.status,
    paymentMethod: order.paymentMethod,
    paymentStatus: order.paymentStatus,
    paymentDueAt: order.paymentDueAt,
    createdAt: order.createdAt,
    subtotalTry: order.subtotalTry,
    shippingTry: order.shippingTry,
    discountTry: order.discountTry,
    totalTry: order.totalTry,
    items,
    steps,
    expired: isExpiredCancellation(order.status, history),
    latestReceipt: receipt
      ? {
          review: receipt.review,
          rejectionReason: receipt.rejectionReason,
          mimeType: receipt.mimeType,
          sizeBytes: receipt.sizeBytes,
        }
      : null,
    shipment:
      order.carrierName && order.trackingNumber
        ? {
            carrierName: order.carrierName,
            trackingNumber: order.trackingNumber,
            trackingUrl: carrierTrackingUrl(order.carrierName, order.trackingNumber),
          }
        : null,
    bankAccounts: accounts,
    storeWhatsapp: purchase.whatsapp,
  };
});
