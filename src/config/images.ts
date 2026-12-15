/**
 * next/image: الصور البعيدة المسموحة = الـ bucket العام على R2 بس.
 * نقي — next.config.ts بيمرّر optionalServerEnv("R2_PUBLIC_URL"). بالـ CI (build بدون R2)
 * القائمة فاضية، وبالإنتاج instrumentation.ts بيفرض وجود المتغير.
 */
export function r2RemotePatterns(publicUrl: string | undefined): URL[] {
  return publicUrl ? [new URL(`${publicUrl}/**`)] : [];
}

/**
 * next/image `deviceSizes` (issue #6) = عروض النسخ بالظبط (VARIANT_WIDTHS بـ features/catalog/image-variants.ts)
 * ← كل وصف بالـ srcset (480w/960w/1600w) صحيح للملف وراه. أرقام ثابتة حتى ما يستورد الـ config كود
 * التطبيق؛ image-loader.test.ts بيتأكد إنها ما بتنحرف عن VARIANT_WIDTHS.
 */
export const IMAGE_DEVICE_SIZES = [480, 960, 1600];
