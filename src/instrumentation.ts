import { assertClientEnv, assertServerEnv } from "@/config/env";

/** Next بيستدعيها مرة وحدة وقت إقلاع السيرفر: متغير ناقص أو غلط ← التطبيق ما بيقلع */
export function register() {
  assertServerEnv();
  assertClientEnv();
}
