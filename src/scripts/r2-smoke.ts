/**
 * فحص R2 الحقيقي (مش جزء من pnpm test): pnpm r2:smoke
 *
 * private: put ← signedGetUrl ← fetch ونفس المحتوى ← delete ← الرابط بيرجع 404
 * public:  put ← fetch عبر R2_PUBLIC_URL ونفس المحتوى ← delete
 *
 * ما بيطبع مفاتيح ولا روابط (الرابط الموقّع فيه توقيع صالح لـ 5 دقايق).
 */

import { randomUUID } from "node:crypto";
import { serverEnv } from "@/config/env";
import { getStorage, publicUrl } from "@/lib/storage";

// env.ts و storage بيقروا متغيرات R2 عند أول استخدام، فتحميلها هون كافي
try {
  process.loadEnvFile(".env.local");
} catch {}

const storage = getStorage();
let failed = false;

function report(step: string, ok: boolean, detail = "") {
  console.log(`${ok ? "✓" : "✗"} ${step}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failed = true;
  return ok;
}

/** رسالة الخطأ بدون أي قيمة من متغيرات R2 */
function safeMessage(e: unknown) {
  let msg = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
  for (const name of [
    "R2_ACCOUNT_ID",
    "R2_ACCESS_KEY_ID",
    "R2_SECRET_ACCESS_KEY",
    "R2_PUBLIC_URL",
  ] as const) {
    let v: string;
    try {
      v = serverEnv[name];
    } catch {
      continue; // متغير غلط — رسالة env.ts ما فيها القيمة
    }
    msg = msg.split(v).join(`<${name}>`);
  }
  return msg.slice(0, 200);
}

async function fetchText(url: string) {
  const res = await fetch(url, { cache: "no-store" });
  return { status: res.status, body: res.ok ? await res.text() : "" };
}

async function check(bucket: "private" | "public") {
  const key = `smoke/${randomUUID()}.txt`;
  const content = `r2-smoke ${bucket} ${randomUUID()}`;
  let stored = false;

  try {
    await storage.put(bucket, key, new TextEncoder().encode(content), "text/plain");
    stored = true;
    report(`${bucket}: put`, true);

    const url = bucket === "private" ? await storage.signedGetUrl(key, 300) : publicUrl(key);
    const got = await fetchText(url);
    report(
      `${bucket}: ${bucket === "private" ? "signed URL" : "public URL"} returns the same content`,
      got.status === 200 && got.body === content,
      got.status === 200 ? (got.body === content ? "" : "content differs") : `HTTP ${got.status}`,
    );

    if (bucket === "private") {
      // الـ bucket الخاص لازم يرفض الوصول بدون توقيع
      const unsigned = await fetchText(url.split("?")[0]);
      report("private: unsigned URL is denied", unsigned.status !== 200, `HTTP ${unsigned.status}`);
    }

    await storage.delete(bucket, key);
    stored = false;
    report(`${bucket}: delete`, true);

    // العام ممكن ينخدم من الكاش بعد الحذف، فالتحقق للخاص بس
    if (bucket === "private") {
      const after = await fetchText(await storage.signedGetUrl(key, 60));
      report("private: object is gone after delete", after.status === 404, `HTTP ${after.status}`);
    }
  } catch (e) {
    report(`${bucket}: unexpected error`, false, safeMessage(e));
  } finally {
    if (stored) await storage.delete(bucket, key).catch(() => {});
  }
}

await check("private");
await check("public");

console.log(failed ? "\nR2 smoke: FAILED" : "\nR2 smoke: OK");
process.exit(failed ? 1 : 0);
