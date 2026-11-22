import "server-only";
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import { serverEnv } from "@/config/env";

/**
 * تشفير أسرار بتنحفظ بالـ DB (مفتاح الـ AI من اللوحة): AES-256-GCM، والمفتاح مشتق بـ HKDF من
 * `BETTER_AUTH_SECRET` (ما في متغير جديد). الصيغة: `v1.<iv>.<tag>.<ciphertext>` (base64url).
 *
 * تغيير `BETTER_AUTH_SECRET` ← الأسرار القديمة ما بتنفك (`openSecret` بيرجّع null) — الأدمن بيعيّن
 * المفتاح من جديد. ما في سر بينطبع أو بيرجع للمتصفح.
 */

const VERSION = "v1";

function key(): Buffer {
  return Buffer.from(
    hkdfSync("sha256", serverEnv.BETTER_AUTH_SECRET, "sam-kozmetik", "settings-secrets/v1", 32),
  );
}

export function sealSecret(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return [VERSION, iv, cipher.getAuthTag(), data]
    .map((p) => (typeof p === "string" ? p : p.toString("base64url")))
    .join(".");
}

/** null = صيغة غلط، أو اتشفّر بسر تاني (تغيّر `BETTER_AUTH_SECRET`)، أو انعدّل */
export function openSecret(sealed: string): string | null {
  const [version, iv, tag, data] = sealed.split(".");
  if (version !== VERSION || !iv || !tag || !data) return null;
  try {
    const decipher = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64url"));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([
      decipher.update(Buffer.from(data, "base64url")),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    return null;
  }
}
