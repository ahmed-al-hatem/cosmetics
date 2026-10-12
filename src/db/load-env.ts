/**
 * تحميل متغيرات البيئة لسكربتات قاعدة البيانات (seed / migrate / test-reset) برا Next.js.
 *
 * ⚠️ لازم يكون أول import بأي سكربت قبل "@/db": الـ imports بـ ESM بتتنفّذ بالترتيب،
 * و src/db/index.ts بيقرأ DATABASE_URL لحظة استيراده.
 *
 * DB_TARGET=test ← DATABASE_URL يصير قيمة DATABASE_URL_TEST (بعد فحوصات الأمان).
 */

try {
  // ما بيكتب فوق متغير موجود أصلاً. على Vercel/VPS ما في ملف والمتغيرات حقيقية.
  process.loadEnvFile(".env.local");
} catch {}

/** قيمة DATABASE_URL الأصلية (production) قبل أي تبديل */
export const PRODUCTION_DATABASE_URL = process.env.DATABASE_URL ?? "";

export const DB_TARGET = process.env.DB_TARGET === "test" ? "test" : "production";

function endpointHost(url: string): string {
  try {
    return new URL(url).hostname.replace("-pooler", "").toLowerCase();
  } catch {
    return "";
  }
}

/** يرمي خطأ إذا DATABASE_URL_TEST ممكن يأشّر على production. ما بيطبع أي URL. */
export function assertSafeTestTarget(): string {
  const testUrl = process.env.DATABASE_URL_TEST ?? "";
  if (!testUrl.trim()) {
    throw new Error("DATABASE_URL_TEST is empty — refusing to run against the test target.");
  }
  if (testUrl === PRODUCTION_DATABASE_URL) {
    throw new Error("DATABASE_URL_TEST equals DATABASE_URL — refusing to touch production.");
  }
  const testHost = endpointHost(testUrl);
  if (!testHost) {
    throw new Error("DATABASE_URL_TEST is not a valid URL.");
  }
  if (PRODUCTION_DATABASE_URL && testHost === endpointHost(PRODUCTION_DATABASE_URL)) {
    throw new Error(
      "DATABASE_URL_TEST points at the same Neon endpoint as DATABASE_URL — refusing to touch production.",
    );
  }
  return testUrl;
}

if (DB_TARGET === "test") {
  process.env.DATABASE_URL = assertSafeTestTarget();
}

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is not set.");
}
