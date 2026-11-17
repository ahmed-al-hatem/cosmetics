/**
 * `?next=` بعد الدخول — مسار داخلي بس (ضد open redirect). نقي: سيرفر + كلاينت.
 *
 * مرفوض: أي URL كامل (`https://evil.example`)، protocol-relative (`//evil.example`)،
 * backslash (`/\evil.example` — المتصفح بيعامله متل `/`)، أحرف تحكم (tab/newline بيشيلها
 * المتصفح من الـ URL فبتصير `//`)، ومسارات `/api/`. أي شي مرفوض ← `fallback`.
 */
export function safeNextPath(next: string | null | undefined, fallback = "/"): string {
  if (typeof next !== "string" || next.length === 0 || next.length > 2048) return fallback;
  if (!next.startsWith("/") || next.startsWith("//")) return fallback;
  if (/[\\\u0000-\u001f\u007f]/.test(next)) return fallback;

  const base = "http://next.invalid";
  let url: URL;
  try {
    url = new URL(next, base);
  } catch {
    return fallback;
  }
  if (url.origin !== base) return fallback;
  if (url.pathname === "/api" || url.pathname.startsWith("/api/")) return fallback;

  return url.pathname + url.search + url.hash;
}
