/**
 * next/image: الصور البعيدة المسموحة = الـ bucket العام على R2 بس.
 * نقي — next.config.ts بيمرّر optionalServerEnv("R2_PUBLIC_URL"). بالـ CI (build بدون R2)
 * القائمة فاضية، وبالإنتاج instrumentation.ts بيفرض وجود المتغير.
 */
export function r2RemotePatterns(publicUrl: string | undefined): URL[] {
  return publicUrl ? [new URL(`${publicUrl}/**`)] : [];
}
