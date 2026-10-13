import { afterAll, beforeAll } from "vitest";

/**
 * Setup لكل *.int.test.ts: بيوجّه DATABASE_URL لـ Neon branch الـ test قبل أي import لـ @/db.
 * بيتنفّذ قبل imports ملف الاختبار (vitest setupFiles)، فـ @/db بيقرأ الـ URL الصحيح.
 * ما في skip: بدون DATABASE_URL_TEST الاختبارات بتفشل.
 */
// ⚠️ target-test لازم يتنفّذ قبل load-env
await import("./scripts/target-test");

try {
  await import("./load-env"); // بيرمي إذا DATABASE_URL_TEST فاضي أو بيأشّر على production
} catch (err) {
  const reason = err instanceof Error ? err.message : String(err);
  throw new Error(
    `Integration tests need DATABASE_URL_TEST (Neon "test" branch) in .env.local — ${reason}`,
  );
}

// تسخين الاتصال قبل أي hook: فتح اتصال جديد (TLS + WebSocket) هو أضعف نقطة
// على شبكة متقطعة، والـ hooks ما إلها retry — فشل أول query بيتخطّى الملف كله
beforeAll(async () => {
  const { db } = await import("@/db");
  const { sql } = await import("drizzle-orm");
  for (let attempt = 1; ; attempt++) {
    try {
      await db.execute(sql`select 1`);
      return;
    } catch (err) {
      if (attempt >= 3) throw err;
      await new Promise((r) => setTimeout(r, 1000 * attempt));
    }
  }
});

afterAll(async () => {
  const { db } = await import("@/db");
  await db.$client.end();
});
