"use server";

import { refreshCatalogStock } from "@/features/catalog/server/stock-refresh";
import { changesAvailability } from "@/features/orders/status";
import { requireAdmin } from "@/features/auth/server/guard";
import type { AuthErrorCode } from "@/features/auth/errors";
import type { TransitionErrorCode } from "@/features/orders/errors";
import { adminTransitionSchema, extendPaymentDueSchema } from "@/features/orders/schemas";
import { reviewReceiptSchema } from "@/features/payments/schemas";
import type { ReceiptErrorCode } from "@/features/payments/errors";
import { reviewReceipt } from "@/features/payments/server/receipts";
import { type ActionResult, type CommonErrorCode, toActionResult } from "@/utils/action-result";
import { extendPaymentDue, transitionOrder } from "./transition";

/**
 * أكشنات صفحة الطلب باللوحة. كلها: requireAdmin() أول شي (الأدمن المحظور ← FORBIDDEN)، Zod،
 * والتغيير عبر transitionOrder / extendPaymentDue / reviewReceipt (transaction + سجل باسم الأدمن).
 * صفحات اللوحة وصفحة الطلب `/order/[token]` ƒ — ما في revalidate؛ الواجهة بتعمل router.refresh().
 */

type AdminOrderErrorCode = TransitionErrorCode | AuthErrorCode | CommonErrorCode;

export async function transitionOrderAction(
  raw: unknown,
): Promise<ActionResult<void, AdminOrderErrorCode>> {
  try {
    const admin = await requireAdmin();
    const parsed = adminTransitionSchema.safeParse(raw);
    if (!parsed.success) return toActionResult(parsed.error);
    const input = parsed.data;

    await transitionOrder(input.orderId, input.to, {
      actorId: admin.id,
      ...(input.to === "new" && { paymentStatus: input.paymentStatus }),
      ...(input.to === "shipped" && {
        carrierName: input.carrierName,
        trackingNumber: input.trackingNumber,
      }),
      ...(input.to === "cancelled" && { cancelReason: input.reason }),
      ...(input.to === "returned" && { restock: input.restock }),
    });
    if (changesAvailability(input.to, input.to === "returned" ? { restock: input.restock } : {})) {
      refreshCatalogStock();
    }
    return { ok: true, data: undefined };
  } catch (e) {
    return toActionResult<TransitionErrorCode | AuthErrorCode>(e);
  }
}

export async function extendPaymentDueAction(
  raw: unknown,
): Promise<ActionResult<void, AdminOrderErrorCode>> {
  try {
    const admin = await requireAdmin();
    const parsed = extendPaymentDueSchema.safeParse(raw);
    if (!parsed.success) return toActionResult(parsed.error);

    await extendPaymentDue(parsed.data.orderId, parsed.data.hours, admin.id);
    return { ok: true, data: undefined };
  } catch (e) {
    return toActionResult<TransitionErrorCode | AuthErrorCode>(e);
  }
}

/** اعتماد أو رفض إشعار الحوالة. الرفض بدون سبب ← INVALID_INPUT (والسيرفر بيرفضه كمان) */
export async function reviewReceiptAction(
  raw: unknown,
): Promise<
  ActionResult<void, ReceiptErrorCode | TransitionErrorCode | AuthErrorCode | CommonErrorCode>
> {
  try {
    const admin = await requireAdmin();
    const parsed = reviewReceiptSchema.safeParse(raw);
    if (!parsed.success) return toActionResult(parsed.error);
    const input = parsed.data;

    await reviewReceipt(
      input.receiptId,
      input.decision,
      admin.id,
      input.decision === "reject" ? input.reason : undefined,
    );
    return { ok: true, data: undefined };
  } catch (e) {
    return toActionResult<ReceiptErrorCode | TransitionErrorCode | AuthErrorCode>(e);
  }
}
