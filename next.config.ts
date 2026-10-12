import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    serverActions: {
      // إشعار الحوالة حدّه 4MB (حد Vercel ~4.5MB) — هامش فوقه للـ FormData
      bodySizeLimit: "5mb",
    },
  },
};

export default nextConfig;
