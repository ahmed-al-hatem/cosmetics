import "server-only";
import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { rateLimits } from "@/db/schema";

export type RateLimit = { max: number; windowMs: number };

/**
 * عدّاد بنافذة ثابتة بجدول `rate_limit` تبع Better Auth (مشترك بين instances الـ serverless، بدون
 * Redis ولا migration). المفاتيح لازم يكون إلها بادئة خاصة (`track:`، `ai:`) حتى ما تتلاقى مع
 * مفاتيح Better Auth (`<ip>/<path>`). `last_request` هون = بداية النافذة، مش آخر طلب.
 * ذرّي: upsert واحد، فطلبين بنفس اللحظة ما بيعدّوا مرة وحدة.
 * @returns true = مسموح (المحاولة انحسبت)
 */
export async function consumeRateLimit(key: string, limit: RateLimit, now = Date.now()) {
  const expired = sql`"rate_limit"."last_request" <= ${now - limit.windowMs}`;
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
  return row!.count <= limit.max;
}
