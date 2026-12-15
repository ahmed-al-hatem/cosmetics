import "server-only";
import { after } from "next/server";
import sharp from "sharp";
import { getStorage } from "@/lib/storage";
import { VARIANT_EFFORT, VARIANT_QUALITY } from "@/features/catalog/constants";
import { variantKey, variantKeys, variantWidths } from "@/features/catalog/image-variants";

/**
 * نسخ الصور المصغّرة على الـ bucket العام (issue #4). بتنعمل بالخلفية بعد رفع الأصلية (`after()`):
 * الرفع ما بيفشل أبداً بسببها، والنسخة الناقصة بيكمّلها الـ cron (#5).
 * العروض والتسمية من `@/features/catalog/image-variants` (نقي).
 */

export type GenerateResult = {
  key: string;
  /** عروض انعملت بتصغير الأصلية */
  written: number[];
  /** عروض مش أصغر من الأصلية ← انحفظت الأصلية نفسها تحت اسم النسخة (بدون إعادة ضغط) */
  copied: number[];
  /** عروض فشلت (ضغط أو رفع) — كل وحدة انسجلت بالـ log */
  failed: number[];
};

const PUT_ATTEMPTS = 2;

/** رفع بمحاولتين، و`retryDelayMs` بيناتهم. بيرمي آخر خطأ */
async function putWithRetry(key: string, body: Uint8Array, retryDelayMs: number) {
  for (let attempt = 1; ; attempt++) {
    try {
      await getStorage().put("public", key, body, "image/webp");
      return;
    } catch (e) {
      if (attempt >= PUT_ATTEMPTS) throw e;
      if (retryDelayMs > 0) await new Promise((r) => setTimeout(r, retryDelayMs));
    }
  }
}

/**
 * بيكتب كل نسخ `key` من الـ WebP اللي بالذاكرة (الأصلية المحفوظة). ما بيرمي أبداً.
 * العروض وحدة ورا وحدة (صورة 1600px وحدة بالذاكرة بكل لحظة). عرض مش أصغر من الأصلية
 * (صورة صغيرة، أو نسخة الـ 1600 للبانر) ← الأصلية نفسها تحت اسم النسخة، فكل صورة إلها كل نسخها.
 * `widths` (الـ cron، #5): بس هالعروض (من عروض المفتاح)، حتى ما ينعاد كتابة نسخة موجودة.
 * بدونه ← كل العروض (الرفع، #4).
 */
export async function generateVariants(
  key: string,
  source: Uint8Array,
  opts: { retryDelayMs?: number; widths?: readonly number[] } = {},
): Promise<GenerateResult> {
  const retryDelayMs = opts.retryDelayMs ?? 500;
  const result: GenerateResult = { key, written: [], copied: [], failed: [] };
  const only = opts.widths;
  const widths = only ? variantWidths(key).filter((w) => only.includes(w)) : variantWidths(key);
  if (widths.length === 0) return result; // شعار ماركة، بادئة مش معروفة، أو ما في عرض مطلوب

  let srcWidth: number;
  try {
    const meta = await sharp(source).metadata();
    if (!meta.width) throw new Error("image has no width");
    srcWidth = meta.width;
  } catch (err) {
    console.error("image variants failed", { key, err });
    result.failed.push(...widths);
    return result;
  }

  for (const width of widths) {
    const copy = srcWidth <= width;
    let body: Uint8Array;
    if (copy) {
      body = source;
    } else {
      try {
        body = await sharp(source)
          .resize(width, null, { fit: "inside", withoutEnlargement: true })
          .webp({ quality: VARIANT_QUALITY, effort: VARIANT_EFFORT })
          .toBuffer();
      } catch (err) {
        // خطأ ضغط ما بيتعاد (رح يفشل نفس الشي)
        console.error("image variants failed", { key, width, err });
        result.failed.push(width);
        continue;
      }
    }
    try {
      await putWithRetry(variantKey(key, width), body, retryDelayMs);
      (copy ? result.copied : result.written).push(width);
    } catch (err) {
      console.error("image variants failed", { key, width, err });
      result.failed.push(width);
    }
  }
  return result;
}

/** `after(() => generateVariants(key, source))` — بالخلفية بعد ما يوصل الرد. لازم جوا request */
export function generateVariantsLater(key: string, source: Uint8Array): void {
  if (variantWidths(key).length === 0) return;
  after(() => generateVariants(key, source));
}

/** النسخ اللي بتنحذف مع الأصلية. مفتاح غريب (مش .webp) ← الأصلية بس */
function withVariants(key: string): string[] {
  try {
    return [key, ...variantKeys(key)];
  } catch {
    return [key];
  }
}

/** بيحذف كل صورة أصلية مع نسخها. allSettled: كل فشل بينسجل، وما بيرمي أبداً */
export async function deletePublicImages(keys: string[], label: string): Promise<void> {
  const all = keys.flatMap(withVariants);
  const results = await Promise.allSettled(all.map(async (k) => getStorage().delete("public", k)));
  results.forEach((r, i) => {
    if (r.status === "rejected") console.error(`${label} delete failed`, all[i], r.reason);
  });
}

/** `after(() => deletePublicImages([key], label))` بعد الـ commit؛ null ← ولا شي */
export function deletePublicImageLater(key: string | null, label: string): void {
  if (!key) return;
  after(() => deletePublicImages([key], label));
}
