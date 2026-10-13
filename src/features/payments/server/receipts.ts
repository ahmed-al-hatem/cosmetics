import "server-only";
import { randomUUID } from "node:crypto";
import { and, count, eq, gte } from "drizzle-orm";
import { db, type Executor, type Tx } from "@/db";
import { orderStatusHistory, orders, paymentReceipts, users } from "@/db/schema";
import { checkReceiptFile, RECEIPT_MAX_BYTES, type ReceiptFileError } from "@/utils/file-type";
import { getStorage } from "@/lib/storage";
import { lockOrder, transitionOrderTx } from "@/features/orders/server/transition";

/* ───────────────────────── Types ───────────────────────── */

type Order = typeof orders.$inferSelect;

export type ReceiptErrorCode =
  | ReceiptFileError
  | "ORDER_NOT_FOUND"
  | "NOT_BANK_TRANSFER"
  | "NOT_AWAITING_PAYMENT"
  | "RECEIPT_UNDER_REVIEW"
  | "RATE_LIMITED"
  | "RECEIPT_NOT_FOUND"
  | "ALREADY_REVIEWED"
  | "REASON_REQUIRED"
  | "FORBIDDEN";

export class ReceiptError extends Error {
  constructor(
    public code: ReceiptErrorCode,
    public details?: unknown,
  ) {
    super(code);
  }
}

export type UploadedReceipt = {
  receiptId: number;
  orderId: string;
  orderNumber: number;
  customerName: string;
  totalTry: number;
};

const UPLOADS_PER_ORDER_PER_HOUR = 5;
const SIGNED_URL_TTL_SECONDS = 5 * 60;
/** بعد الرفض: أقل مهلة بتضل للزبون حتى يرفع إشعار جديد */
const MIN_HOURS_AFTER_REJECT = 24;

/* ───────────────────────── Upload (customer) ───────────────────────── */

/**
 * رفع إشعار حوالة من صفحة الطلب (بدون تسجيل دخول — التوكن هو الصلاحية).
 * الملف بيترفع لـ R2 أولاً، بعدين الـ transaction. إذا فشلت، الملف بينحذف.
 */
export async function uploadReceipt(trackingToken: string, file: Blob): Promise<UploadedReceipt> {
  // الحجم قبل قراءة الملف بالذاكرة
  if (file.size > RECEIPT_MAX_BYTES) throw new ReceiptError("FILE_TOO_LARGE");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const checked = checkReceiptFile(bytes);
  if (!checked.ok) throw new ReceiptError(checked.code);

  // فحص مبدئي بدون قفل — حتى ما نرفع ملف لـ R2 على الفاضي
  const [found] = await db.select().from(orders).where(eq(orders.trackingToken, trackingToken));
  if (!found) throw new ReceiptError("ORDER_NOT_FOUND");
  await assertCanUpload(db, found);

  const key = `receipts/${found.id}/${randomUUID()}.${checked.ext}`;
  const storage = getStorage();
  await storage.put("private", key, bytes, checked.mime);

  try {
    return await db.transaction(async (tx) => {
      // إعادة التحقق بعد القفل: ممكن الحالة تغيّرت أثناء الرفع
      const order = await lockOrder(tx, found.id);
      await assertCanUpload(tx, order);

      const [receipt] = await tx
        .insert(paymentReceipts)
        .values({
          orderId: order.id,
          storageKey: key,
          mimeType: checked.mime,
          sizeBytes: checked.size,
        })
        .returning({ id: paymentReceipts.id });

      await tx.update(orders).set({ paymentStatus: "submitted" }).where(eq(orders.id, order.id));

      await tx.insert(orderStatusHistory).values({
        orderId: order.id,
        fromStatus: order.status,
        toStatus: order.status,
        changedBy: null,
        source: "customer",
        note: "رفع إشعار حوالة",
      });

      return {
        receiptId: receipt.id,
        orderId: order.id,
        orderNumber: order.orderNumber,
        customerName: order.customerName,
        totalTry: order.totalTry,
      };
    });
  } catch (err) {
    await storage
      .delete("private", key)
      .catch((e: unknown) => console.error("receipt cleanup failed", key, e));
    throw err;
  }
}

async function assertCanUpload(exec: Executor, order: Order) {
  if (order.paymentMethod !== "bank_transfer") throw new ReceiptError("NOT_BANK_TRANSFER");
  if (order.status !== "awaiting_payment") {
    throw new ReceiptError("NOT_AWAITING_PAYMENT", { status: order.status });
  }
  if (order.paymentStatus === "submitted") throw new ReceiptError("RECEIPT_UNDER_REVIEW");

  const since = new Date(Date.now() - 3_600_000);
  const [{ n }] = await exec
    .select({ n: count() })
    .from(paymentReceipts)
    .where(and(eq(paymentReceipts.orderId, order.id), gte(paymentReceipts.uploadedAt, since)));
  if (n >= UPLOADS_PER_ORDER_PER_HOUR) throw new ReceiptError("RATE_LIMITED");
}

/* ───────────────────────── Admin ───────────────────────── */

/** رابط موقّع لعرض الإشعار — 5 دقائق، للأدمن فقط */
export async function getReceiptUrl(receiptId: number, actorId: string): Promise<string> {
  await assertAdmin(actorId);
  const [receipt] = await db
    .select({ storageKey: paymentReceipts.storageKey })
    .from(paymentReceipts)
    .where(eq(paymentReceipts.id, receiptId));
  if (!receipt) throw new ReceiptError("RECEIPT_NOT_FOUND");
  return getStorage().signedGetUrl(receipt.storageKey, SIGNED_URL_TTL_SECONDS);
}

/**
 * مراجعة إشعار الحوالة.
 * - approve: الإشعار approved والطلب awaiting_payment → new (paymentStatus = verified)
 * - reject: السبب إلزامي، paymentStatus = rejected والطلب بيضل awaiting_payment
 *   حتى يرفع الزبون غيره. المهلة بتصير على الأقل الآن + 24 ساعة.
 * القفل: الطلب ثم الإشعار — نفس ترتيب uploadReceipt.
 */
export async function reviewReceipt(
  receiptId: number,
  decision: "approve" | "reject",
  actorId: string,
  reason?: string,
): Promise<Order> {
  const rejectionReason = reason?.trim();
  if (decision === "reject" && !rejectionReason) throw new ReceiptError("REASON_REQUIRED");
  await assertAdmin(actorId);

  const [ref] = await db
    .select({ orderId: paymentReceipts.orderId })
    .from(paymentReceipts)
    .where(eq(paymentReceipts.id, receiptId));
  if (!ref) throw new ReceiptError("RECEIPT_NOT_FOUND");

  return db.transaction(async (tx) => {
    const order = await lockOrder(tx, ref.orderId);
    const receipt = await lockPendingReceipt(tx, receiptId);
    const now = new Date();

    if (decision === "approve") {
      await tx
        .update(paymentReceipts)
        .set({ review: "approved", reviewedBy: actorId, reviewedAt: now })
        .where(eq(paymentReceipts.id, receipt.id));
      return transitionOrderTx(tx, order.id, "new", { actorId, note: "تأكيد الحوالة" });
    }

    if (order.status !== "awaiting_payment") {
      throw new ReceiptError("NOT_AWAITING_PAYMENT", { status: order.status });
    }

    await tx
      .update(paymentReceipts)
      .set({ review: "rejected", reviewedBy: actorId, reviewedAt: now, rejectionReason })
      .where(eq(paymentReceipts.id, receipt.id));

    // null = بدون إلغاء تلقائي → بيضل null
    const minDue = new Date(now.getTime() + MIN_HOURS_AFTER_REJECT * 3_600_000);
    const extend = order.paymentDueAt !== null && order.paymentDueAt < minDue;
    const paymentDueAt = extend ? minDue : order.paymentDueAt;

    const [updated] = await tx
      .update(orders)
      .set({ paymentStatus: "rejected", paymentDueAt })
      .where(eq(orders.id, order.id))
      .returning();

    await tx.insert(orderStatusHistory).values({
      orderId: order.id,
      fromStatus: order.status,
      toStatus: order.status,
      changedBy: actorId,
      source: "admin",
      note:
        `رفض إشعار الحوالة: ${rejectionReason}` +
        (extend ? ` — تمديد المهلة ${MIN_HOURS_AFTER_REJECT} ساعة` : ""),
    });

    return updated;
  });
}

/* ───────────────────────── Helpers ───────────────────────── */

async function assertAdmin(actorId: string) {
  const [u] = await db.select({ role: users.role }).from(users).where(eq(users.id, actorId));
  if (u?.role !== "admin") throw new ReceiptError("FORBIDDEN");
}

async function lockPendingReceipt(tx: Tx, receiptId: number) {
  const [receipt] = await tx
    .select()
    .from(paymentReceipts)
    .where(eq(paymentReceipts.id, receiptId))
    .for("update");
  if (!receipt) throw new ReceiptError("RECEIPT_NOT_FOUND");
  if (receipt.review !== "pending") {
    throw new ReceiptError("ALREADY_REVIEWED", { review: receipt.review });
  }
  return receipt;
}
