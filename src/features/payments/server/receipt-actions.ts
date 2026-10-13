"use server";

import { after } from "next/server";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { uploadReceiptSchema } from "@/features/payments/schemas";
import { verifyTurnstile } from "@/lib/turnstile";
import { notifyReceiptUploaded } from "@/features/orders/server/notify";
import { ReceiptError, uploadReceipt, type ReceiptErrorCode } from "./receipts";

export type UploadReceiptResult =
  | { ok: true }
  | {
      ok: false;
      code: ReceiptErrorCode | "INVALID_INPUT" | "BOT_CHECK_FAILED" | "UNKNOWN";
      details?: unknown;
    };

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
  if (!parsed.success) {
    return {
      ok: false,
      code: "INVALID_INPUT",
      details: parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
    };
  }

  const h = await headers();
  const clientIp = h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;

  if (!(await verifyTurnstile(parsed.data.turnstileToken, clientIp))) {
    return { ok: false, code: "BOT_CHECK_FAILED" };
  }

  try {
    const receipt = await uploadReceipt(parsed.data.trackingToken, parsed.data.file);

    // إشعار تيليجرام بعد إرسال الرد — فشله ما بيأثر على العميل
    after(() => notifyReceiptUploaded(receipt).catch((e) => console.error("telegram failed", e)));

    revalidatePath(`/order/${parsed.data.trackingToken}`);
    return { ok: true };
  } catch (e) {
    if (e instanceof ReceiptError) return { ok: false, code: e.code, details: e.details };
    console.error("uploadReceipt failed", e);
    return { ok: false, code: "UNKNOWN" };
  }
}
