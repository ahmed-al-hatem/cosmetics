import "server-only";
import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { orders, rateLimits } from "@/db/schema";
import { AppError } from "@/utils/app-error";
import type { TrackErrorCode } from "@/features/orders/errors";
import { isTrackingToken, TRACK_LIMIT } from "@/features/orders/track";
import type { TrackOrderInput } from "@/features/orders/schemas";

export class TrackError extends AppError<TrackErrorCode> {}

/**
 * عدّاد محاولات التتبّع لكل IP — بجدول `rate_limit` تبع Better Auth (مشترك بين instances الـ
 * serverless، بدون Redis ولا migration). مفاتيحنا `track:<ip>` وما بتتلاقى مع مفاتيح Better Auth
 * (`<ip>/<path>`). هون `last_request` = بداية النافذة (نافذة ثابتة)، مش آخر طلب.
 * ذرّي: upsert واحد، فطلبين بنفس اللحظة ما بيعدّوا مرة وحدة.
 * @returns true = مسموح (المحاولة انحسبت)
 */
export async function consumeTrackAttempt(clientIp: string | null, now = Date.now()) {
  const key = `track:${clientIp ?? "unknown"}`;
  const expired = sql`"rate_limit"."last_request" <= ${now - TRACK_LIMIT.windowMs}`;
  const [row] = await db
    .insert(rateLimits)
    .values({ id: randomUUID(), key, count: 1, lastRequest: now })
    .onConflictDoUpdate({
      target: rateLimits.key,
      set: {
        count: sql`case when ${expired} then 1 else "rate_limit"."count" + 1 end`,
        lastRequest: sql`case when ${expired} then ${now} else "rate_limit"."last_request" end`,
      },
    })
    .returning({ count: rateLimits.count });
  return row!.count <= TRACK_LIMIT.max;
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
