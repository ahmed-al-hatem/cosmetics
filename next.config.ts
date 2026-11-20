import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";
import createNextIntlPlugin from "next-intl/plugin";
import { r2PrivateOrigin, securityHeaders } from "./src/config/csp";
import { optionalServerEnv } from "./src/config/env";
import { r2RemotePatterns } from "./src/config/images";

// بيقرأ src/i18n/request.ts (المسار الافتراضي)
const withNextIntl = createNextIntlPlugin();

// phase بدل NODE_ENV (ما في process.env برا env.ts)
export default function config(phase: string): NextConfig {
  const r2PublicUrl = optionalServerEnv("R2_PUBLIC_URL");

  return withNextIntl({
    // `next dev` بيكتب AGENTS.md — المرجع عنا CLAUDE.md (وفيه مسار وثائق Next المحلية)
    agentRules: false,
    // بدون X-Powered-By (ما في داعي نعلن الـ framework)
    poweredByHeader: false,
    images: {
      // صور المنتجات من الـ bucket العام بس (غايب بالـ CI ← ولا شي)
      remotePatterns: r2RemotePatterns(r2PublicUrl),
    },
    // CSP و HSTS والباقي (config/csp.ts). بتنحسب وقت الـ build ← تغيير CSP_ENFORCE = redeploy
    async headers() {
      return [
        {
          source: "/:path*",
          headers: securityHeaders({
            r2PublicUrl,
            // معاينة إشعار الحوالة باللوحة (رابط موقّع من الـ bucket الخاص)
            r2PrivateOrigin: r2PrivateOrigin(
              optionalServerEnv("R2_ACCOUNT_ID"),
              optionalServerEnv("R2_PRIVATE_BUCKET"),
            ),
            enforce: optionalServerEnv("CSP_ENFORCE") ?? false,
            dev: phase === PHASE_DEVELOPMENT_SERVER,
          }),
        },
      ];
    },
    // نصوص الصفحات القانونية بتنقرأ بـ fs (features/settings/server/legal.ts) — لازم تنضمّن
    // بالـ server trace تبع الصفحات الأربعة بس، حتى توليدها على الطلب يلاقيها. المفتاح = مسار
    // الـ route بدون route groups (picomatch، فالأقواس escaped)
    outputFileTracingIncludes: {
      "/\\[locale\\]/{privacy,returns,distance-sales,kvkk}": ["./content/legal/**/*"],
    },
    experimental: {
      serverActions: {
        // إشعار الحوالة حدّه 4MB (حد Vercel ~4.5MB) — هامش فوقه للـ FormData
        bodySizeLimit: "5mb",
      },
    },
  });
}
