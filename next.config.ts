import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";
import createNextIntlPlugin from "next-intl/plugin";
import { r2PrivateOrigin, securityHeaders } from "./src/config/csp";
import { optionalServerEnv } from "./src/config/env";
import { IMAGE_DEVICE_SIZES } from "./src/config/images";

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
      // فاضية عن قصد: الـ loader تبعنا ما بيستعملها (بس الـ loader الـ default)، وعلى Vercel
      // /_next/image بيضل شغّال مع loader مخصص ← بدون patterns بيرفض كل رابط (400) وما بيصرف كوتا
      remotePatterns: [],
      // issue #6: كل صورة من R2 بأقرب نسخة WebP جاهزة (#4/#5) ← الموقع ما بيطلب /_next/image أبداً.
      // ميزة Next مش Vercel (بتشتغل على VPS)
      loader: "custom",
      loaderFile: "./src/features/catalog/image-loader.ts",
      // = عروض النسخ بالظبط، وبدون imageSizes ← srcset من 3 عناوين بس (config/images.ts)
      deviceSizes: IMAGE_DEVICE_SIZES,
      imageSizes: [],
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
    experimental: {
      serverActions: {
        // إشعار الحوالة حدّه 4MB (حد Vercel ~4.5MB) — هامش فوقه للـ FormData
        bodySizeLimit: "5mb",
      },
    },
  });
}
