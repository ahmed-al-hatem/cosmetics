import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

// بيقرأ src/i18n/request.ts (المسار الافتراضي)
const withNextIntl = createNextIntlPlugin();

const nextConfig: NextConfig = {
  // `next dev` بيكتب AGENTS.md — المرجع عنا CLAUDE.md (وفيه مسار وثائق Next المحلية)
  agentRules: false,
  experimental: {
    serverActions: {
      // إشعار الحوالة حدّه 4MB (حد Vercel ~4.5MB) — هامش فوقه للـ FormData
      bodySizeLimit: "5mb",
    },
  },
};

export default withNextIntl(nextConfig);
