import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { optionalServerEnv } from "./src/config/env";
import { r2RemotePatterns } from "./src/config/images";

// بيقرأ src/i18n/request.ts (المسار الافتراضي)
const withNextIntl = createNextIntlPlugin();

const nextConfig: NextConfig = {
  // `next dev` بيكتب AGENTS.md — المرجع عنا CLAUDE.md (وفيه مسار وثائق Next المحلية)
  agentRules: false,
  images: {
    // صور المنتجات من الـ bucket العام بس (غايب بالـ CI ← ولا شي)
    remotePatterns: r2RemotePatterns(optionalServerEnv("R2_PUBLIC_URL")),
  },
  // نصوص الصفحات القانونية بتنقرأ بـ fs (features/settings/server/legal.ts) — لازم تنضمّن
  // بالـ server trace حتى إعادة توليد الصفحة تلاقيها. "/*" لأنه الصفحات لسا ما انعملت؛ بتضيق بعدين
  outputFileTracingIncludes: {
    "/*": ["./content/legal/**/*"],
  },
  experimental: {
    serverActions: {
      // إشعار الحوالة حدّه 4MB (حد Vercel ~4.5MB) — هامش فوقه للـ FormData
      bodySizeLimit: "5mb",
    },
  },
};

export default withNextIntl(nextConfig);
