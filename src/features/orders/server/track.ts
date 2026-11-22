import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { orders } from "@/db/schema";
import { consumeRateLimit } from "@/lib/rate-limit";
import { AppError } from "@/utils/app-error";
import type { TrackErrorCode } from "@/features/orders/errors";
import { isTrackingToken, TRACK_LIMIT } from "@/features/orders/track";
import type { TrackOrderInput } from "@/features/orders/schemas";

export class TrackError extends AppError<TrackErrorCode> {}

/** محاولات التتبّع لكل IP (`track:<ip>`) — `lib/rate-limit.ts`. @returns true = مسموح */
export function consumeTrackAttempt(clientIp: string | null, now = Date.now()) {
  return consumeRateLimit(`track:${clientIp ?? "unknown"}`, TRACK_LIMIT, now);
}

/**
 * رقم الطلب + الهاتف (E.164) ← توكن صفحة الطلب. أي فرق بالرقم أو الهاتف ← `TRACK_NOT_FOUND`
 * نفسه (ما منقول أيهما الغلط). فوق الحد ← `RATE_LIMITED` قبل أي بحث.
 */
export async function trackOrder(input: TrackOrderInput, clientIp: string | null) {
  if (!(await consumeTrackAttempt(clientIp))) throw new TrackError("RATE_LIMITED");

  const [order] = await db
    .select({ trackingToken: orders.trackingToken })
    .from(orders)
    .where(and(eq(orders.orderNumber, input.orderNumber), eq(orders.customerPhone, input.phone)));
  if (!order) throw new TrackError("TRACK_NOT_FOUND");
  return { trackingToken: order.trackingToken };
}

export type LastOrderSummary = {
  orderNumber: number;
  totalTry: number;
  status: (typeof orders.$inferSelect)["status"];
};

/** بطاقة «آخر طلب من هذا الجهاز» — التوكن هو الصلاحية (متل صفحة الطلب)، بدون هاتف ولا عنوان */
export async function loadLastOrderSummary(token: string): Promise<LastOrderSummary | null> {
  if (!isTrackingToken(token)) return null;
  const [order] = await db
    .select({ orderNumber: orders.orderNumber, totalTry: orders.totalTry, status: orders.status })
    .from(orders)
    .where(eq(orders.trackingToken, token));
  return order ?? null;
}
