import { toNextJsHandler } from "better-auth/next-js";
import { auth } from "@/lib/auth";

/**
 * كل طلبات Better Auth من المتصفح (/api/auth/*). الـ rate limit (`lib/auth.ts`) بيشتغل بس هون،
 * مش على `auth.api.*` من السيرفر. خارج matcher الـ proxy (`api` مستثنى).
 */
export const { GET, POST } = toNextJsHandler(auth);
