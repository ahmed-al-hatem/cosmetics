import { createAuthClient } from "better-auth/client";

/**
 * Better Auth بالمتصفح — بيحكي مع /api/auth/* بنفس الـ origin (بدون baseURL، فبيشتغل على
 * preview و VPS بدون إعداد). الدخول من هون (مش server action) حتى يمرّ بالـ rate limit.
 * الجلسة بالسيرفر من `getSession()` — ما في store للـ auth.
 */
export const authClient = createAuthClient();
