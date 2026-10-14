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
  /** `next dev`: React بيحتاج eval، وما في HSTS على localhost */
  dev: boolean;
};

export function buildCsp({ r2PublicUrl, dev }: SecurityHeaderOptions): string {
  const r2 = r2PublicUrl ? [new URL(r2PublicUrl).origin] : [];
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
