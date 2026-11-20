/**
 * Security headers + CSP لكل الصفحات (next.config.ts `headers()`). نقي.
 *
 * CSP ثابت **بدون nonce**: الـ nonce لازم يتولّد لكل request، فبيجبر كل الصفحات تصير ƒ
 * وبيكسر الـ ISR (generateStaticParams + revalidate). فـ `script-src` فيه `'unsafe-inline'`
 * لأن Next بيحقن scripts inline (RSC payload) بدون nonce.
 *
 * Report-Only افتراضياً؛ `CSP_ENFORCE=true` بيحوّله لـ Content-Security-Policy بعد فحص الإنتاج.
 * الـ headers بتنحسب وقت الـ build ← تغيير CSP_ENFORCE أو R2_PUBLIC_URL = redeploy.
 * أي سكربت أو دومين خارجي جديد لازم ينضاف هون.
 */

const TURNSTILE = "https://challenges.cloudflare.com";

export type SecurityHeaderOptions = {
  /** رابط الـ bucket العام (صور المنتجات) — غايب بالـ CI */
  r2PublicUrl?: string | undefined;
  /** origin الروابط الموقّعة للـ bucket الخاص (معاينة إشعار الحوالة باللوحة) — `r2PrivateOrigin()` */
  r2PrivateOrigin?: string | undefined;
  /** `next dev`: React بيحتاج eval، وما في HSTS على localhost */
  dev: boolean;
};

/**
 * الروابط الموقّعة (S3 presigner، virtual-hosted): `https://<bucket>.<account>.r2.cloudflarestorage.com`.
 * الرابط نفسه موقّع ومؤقت (5 دقائق)، فالسماح بالـ origin بـ img-src ما بيفتح قراءة لحدا.
 */
export function r2PrivateOrigin(
  accountId: string | undefined,
  bucket: string | undefined,
): string | undefined {
  return accountId && bucket
    ? `https://${bucket}.${accountId}.r2.cloudflarestorage.com`
    : undefined;
}

export function buildCsp({ r2PublicUrl, r2PrivateOrigin, dev }: SecurityHeaderOptions): string {
  const r2 = [
    ...(r2PublicUrl ? [new URL(r2PublicUrl).origin] : []),
    ...(r2PrivateOrigin ? [r2PrivateOrigin] : []),
  ];
  const directives: Record<string, string[]> = {
    "default-src": ["'self'"],
    "script-src": ["'self'", "'unsafe-inline'", ...(dev ? ["'unsafe-eval'"] : []), TURNSTILE],
    "style-src": ["'self'", "'unsafe-inline'"],
    "img-src": ["'self'", "data:", "blob:", ...r2],
    "font-src": ["'self'"],
    "connect-src": ["'self'", TURNSTILE],
    "frame-src": [TURNSTILE],
    "frame-ancestors": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'self'"],
    "object-src": ["'none'"],
  };
  return Object.entries(directives)
    .map(([name, values]) => `${name} ${values.join(" ")}`)
    .join("; ");
}

export function securityHeaders(
  options: SecurityHeaderOptions & { enforce: boolean },
): { key: string; value: string }[] {
  return [
    {
      key: options.enforce ? "Content-Security-Policy" : "Content-Security-Policy-Report-Only",
      value: buildCsp(options),
    },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
    // بدون includeSubDomains/preload: ما منعرف إذا في subdomains لسا مش https
    ...(options.dev ? [] : [{ key: "Strict-Transport-Security", value: "max-age=31536000" }]),
  ];
}
