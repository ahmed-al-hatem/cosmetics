import { afterAll } from "vitest";

/**
 * Setup لكل *.int.test.ts: بيوجّه DATABASE_URL لـ Neon branch الـ test قبل أي import لـ @/db.
 * بيتنفّذ قبل imports ملف الاختبار (vitest setupFiles)، فـ @/db بيقرأ الـ URL الصحيح.
 * ما في skip: بدون DATABASE_URL_TEST الاختبارات بتفشل.
 */
process.env.DB_TARGET = "test";

try {
  await import("./load-env"); // بيرمي إذا DATABASE_URL_TEST فاضي أو بيأشّر على production
} catch (err) {
  const reason = err instanceof Error ? err.message : String(err);
  throw new Error(
    `Integration tests need DATABASE_URL_TEST (Neon "test" branch) in .env.local — ${reason}`,
  );
}

afterAll(async () => {
  const { db } = await import("@/db");
  await db.$client.end();
});
