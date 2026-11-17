"use server";

import { headers } from "next/headers";
import { trackOrderSchema } from "@/features/orders/schemas";
import { type ActionResult, type CommonErrorCode, toActionResult } from "@/utils/action-result";
import type { TrackErrorCode } from "@/features/orders/errors";
import { isTrackingToken } from "@/features/orders/track";
import { type LastOrderSummary, loadLastOrderSummary, trackOrder } from "./track";

export type TrackOrderResult = ActionResult<
  { trackingToken: string },
  TrackErrorCode | CommonErrorCode
>;

/**
 * `/track`: رقم الطلب + الهاتف ← `{ trackingToken }` والواجهة بتحوّل لـ `/order/<token>`.
 * رقم أو هاتف غلط ← `TRACK_NOT_FOUND` واحد؛ فوق الحد (لكل IP) ← `RATE_LIMITED`.
 */
export async function trackOrderAction(raw: unknown): Promise<TrackOrderResult> {
  const parsed = trackOrderSchema.safeParse(raw);
  if (!parsed.success) return toActionResult(parsed.error);

  const h = await headers();
  const clientIp = h.get("x-forwarded-for")?.split(",")[0]?.trim() || null;

  try {
    return { ok: true, data: await trackOrder(parsed.data, clientIp) };
  } catch (e) {
    return toActionResult<TrackErrorCode>(e);
  }
}

/** بطاقة «آخر طلب من هذا الجهاز». null = التوكن مش لطلب (انمسح أو تالف) ← المتصفح بيمسحه */
export async function getLastOrderAction(token: unknown): Promise<LastOrderSummary | null> {
  if (!isTrackingToken(token)) return null;
  return loadLastOrderSummary(token);
}
