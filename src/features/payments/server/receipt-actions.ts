"use server";

import { after } from "next/server";
import { headers } from "next/headers";
import { revalidateLocalePath } from "@/i18n/revalidate";
import { uploadReceiptSchema } from "@/features/payments/schemas";
import { verifyTurnstile } from "@/lib/turnstile";
import { notifyReceiptUploaded } from "@/features/orders/server/notify";
import { type ActionResult, type CommonErrorCode, toActionResult } from "@/utils/action-result";
import type { ReceiptErrorCode } from "@/features/payments/errors";
import { uploadReceipt } from "./receipts";

export type UploadReceiptResult = ActionResult<void, ReceiptErrorCode | CommonErrorCode>;

/**
 * الواجهة تستدعي هذا الـ action من صفحة الطلب /order/[token] بـ FormData:
 * trackingToken, turnstileToken, file
 */
export async function uploadReceiptAction(formData: FormData): Promise<UploadReceiptResult> {
  const parsed = uploadReceiptSchema.safeParse({
    trackingToken: formData.get("trackingToken"),
    turnstileToken: formData.get("turnstileToken"),
    file: formData.get("file"),
  });
  if (!parsed.success) return toActionResult(parsed.error);

  const h = await headers();
  const clientIp = h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;

  if (!(await verifyTurnstile(parsed.data.turnstileToken, clientIp))) {
    return { ok: false, code: "BOT_CHECK_FAILED" };
  }

  try {
    const receipt = await uploadReceipt(parsed.data.trackingToken, parsed.data.file);

    // إشعار تيليجرام بعد إرسال الرد — فشله ما بيأثر على العميل
    after(() => notifyReceiptUploaded(receipt).catch((e) => console.error("telegram failed", e)));

    revalidateLocalePath(`/order/${parsed.data.trackingToken}`);
    return { ok: true, data: undefined };
  } catch (e) {
    return toActionResult<ReceiptErrorCode>(e);
  }
}
