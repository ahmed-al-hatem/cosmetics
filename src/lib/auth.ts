import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { admin } from "better-auth/plugins";
import { nextCookies } from "better-auth/next-js";
import { after } from "next/server";
import { serverEnv } from "@/config/env";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { sendEmail } from "./email";
import { buildResetPasswordEmail, RESET_LINK_MINUTES } from "./reset-password-email";

export const auth = betterAuth({
  secret: serverEnv.BETTER_AUTH_SECRET,
  baseURL: serverEnv.BETTER_AUTH_URL,
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: {
      user: schema.users,
      session: schema.sessions,
      account: schema.accounts,
      verification: schema.verifications,
      rateLimit: schema.rateLimits,
    },
  }),
  // baseURL موثوق تلقائياً؛ هون بس الدومينات الزيادة (مثلاً www)
  trustedOrigins: serverEnv.BETTER_AUTH_TRUSTED_ORIGINS,
  // بيشتغل بس على الـ requests عبر auth.handler (/api/auth/*)، مش auth.api.* من السيرفر.
  // المفتاح = IP من x-forwarded-for (قيمة وحدة بس — Vercel بيكتب فوقه؛ على VPS لازم
  // nginx يحط $remote_addr). بالـ DB حتى يتشارك بين instances الـ serverless
  rateLimit: {
    enabled: true,
    storage: "database",
    customRules: {
      "/sign-in/email": { window: 600, max: 5 },
      "/sign-up/email": { window: 600, max: 5 },
      // كل طلب = إيميل لصاحب العنوان — حد أضيق حتى ما ينستعمل لإزعاجه
      "/request-password-reset": { window: 600, max: 3 },
      "/reset-password": { window: 600, max: 5 },
    },
  },
  advanced: {
    // مربوط بالـ URL مش بـ NODE_ENV: https ← Secure + بادئة __Secure- (Vercel و VPS)
    useSecureCookies: serverEnv.BETTER_AUTH_URL.startsWith("https://"),
    // إيميل الاسترجاع بعد الرد (after): نفس زمن الرد سواء الإيميل مسجّل أو لأ (ما بيكشف
    // الحسابات). برا request (اختبار integration) ← بيكمل لحاله
    backgroundTasks: {
      handler: (task) => {
        try {
          after(task);
        } catch {
          void task;
        }
      },
    },
  },
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    maxPasswordLength: 128,
    // الرابط بالإيميل ← /api/auth/reset-password/<token> ← /reset-password?token=… (صفحتنا)
    resetPasswordTokenExpiresIn: RESET_LINK_MINUTES * 60,
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, url }) => {
      await sendEmail(buildResetPasswordEmail({ to: user.email, name: user.name, url }));
    },
  },
  user: {
    additionalFields: {
      // input: false ← ما بينكتب من sign-up / update-user (الهاتف بالعناوين والطلبات)
      phone: { type: "string", required: false, input: false },
    },
  },
  plugins: [admin({ defaultRole: "customer", adminRoles: ["admin"] }), nextCookies()],
});
