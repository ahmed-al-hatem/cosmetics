/**
 * الـ loader تبع next/image (issue #6) — `images.loaderFile` بـ next.config.ts.
 * نقي (بدون server-only ولا env ولا DB): بيشتغل بالسيرفر وبالمتصفح.
 *
 * كل صورة بتنطلب من R2 بأصغر نسخة عرضها ≥ العرض المطلوب (`<key>-480.webp`…)، وإذا المطلوب
 * أعرض من كل النسخ ← الأصلية. ما في `/_next/image` أبداً ← ولا طلب على Image Optimization تبع Vercel.
 * المقاسات والتسمية من `image-variants.ts` (المصدر الوحيد).
 *
 * الرابط = `${R2_PUBLIC_URL}/${key}` (publicUrl بـ lib/storage.ts) و R2_PUBLIC_URL بدون مسار،
 * فالـ pathname بدون `/` الأولى = مفتاح التخزين.
 */
import type { ImageLoaderProps } from "next/image";
import { variantKey, variantWidths } from "./image-variants";

const WEBP = ".webp";

/** رابط http(s) مطلق لصورة .webp ← مفتاح التخزين. أي شي تاني (نسبي، data:، blob:، png…) ← null */
export function storageKeyFromSrc(src: string): string | null {
  if (!/^https?:\/\//i.test(src)) return null;
  let url: URL;
  try {
    url = new URL(src);
  } catch {
    return null;
  }
  const key = url.pathname.slice(1);
  return key.endsWith(WEBP) && key.length > WEBP.length ? key : null;
}

/** true لصور إلها نسخ (products/، categories/، banners/). شعارات الماركات وأي شي تاني ← false */
export function hasVariants(src: string): boolean {
  const key = storageKeyFromSrc(src);
  return key !== null && variantWidths(key).length > 0;
}

/**
 * أصغر نسخة عرضها ≥ المطلوب؛ ما في ← الرابط الأصلي. ما بيرمي خطأ أبداً.
 * `quality` بيتجاهلها: النسخ ثابتة على q80 من الرفع.
 */
export default function imageLoader({ src, width }: ImageLoaderProps): string {
  const key = storageKeyFromSrc(src);
  if (key === null) return src;
  const chosen = variantWidths(key).find((w) => w >= width);
  if (chosen === undefined) return src;
  const url = new URL(src);
  url.pathname = `/${variantKey(key, chosen)}`;
  return url.toString();
}

/**
 * StoreImage: الصورة بتنعرض أصلية (بدون loader ولا srcset) لما:
 * ما إلها نسخ، أو طلبها المكوّن صراحة (`unoptimized`)، أو نسخة هالـ src فشلت قبل.
 * src جديد بعد فشل ← بيرجع يجرّب النسخ.
 */
export function shouldUseOriginal({
  src,
  unoptimized,
  failedSrc,
}: {
  src: string;
  unoptimized?: boolean;
  failedSrc: string | null;
}): boolean {
  return Boolean(unoptimized) || failedSrc === src || !hasVariants(src);
}
