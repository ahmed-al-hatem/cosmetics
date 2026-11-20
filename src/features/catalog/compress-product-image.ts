import { fitWithin } from "@/features/payments/compress-image";
import { PRODUCT_IMAGE_MAX_BYTES, PRODUCT_IMAGE_MAX_DIMENSION } from "./constants";

/**
 * تصغير صورة منتج بالمتصفح قبل الرفع (بدون مكتبة: canvas). صورة كاميرا الموبايل 4000px و 5–12MB؛
 * بنرسمها من جديد بأطول ضلع 1600 (نفس حد السيرفر) كـ JPEG ← أقل بكتير من حد الرفع (4MB)، والرفع
 * أسرع على الموبايل. الاتجاه من الـ EXIF قبل ما ينشال (الموقع GPS كمان بيروح). السيرفر بيعيد
 * المعالجة (WebP، بدون metadata) — هاد للسرعة بس.
 */

const QUALITY = [0.85, 0.75] as const;

export type PreparedImage =
  { ok: true; file: File } | { ok: false; code: "UNREADABLE" | "IMAGE_TOO_LARGE" };

export async function prepareProductImage(file: File): Promise<PreparedImage> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    // المتصفح ما قدر يقرأها (HEIC على متصفح قديم مثلاً): صغيرة ← السيرفر بيقرّر، وإلا ما في أمل
    return file.size > 0 && file.size <= PRODUCT_IMAGE_MAX_BYTES
      ? { ok: true, file }
      : { ok: false, code: "UNREADABLE" };
  }

  try {
    const { width, height } = fitWithin(bitmap.width, bitmap.height, PRODUCT_IMAGE_MAX_DIMENSION);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return { ok: true, file };
    // خلفية بيضا: PNG شفاف بيصير أسود بالـ JPEG
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(bitmap, 0, 0, width, height);
    for (const quality of QUALITY) {
      const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", quality));
      if (blob && blob.size <= PRODUCT_IMAGE_MAX_BYTES) {
        return { ok: true, file: new File([blob], "product.jpg", { type: "image/jpeg" }) };
      }
    }
    return { ok: false, code: "IMAGE_TOO_LARGE" };
  } finally {
    bitmap.close();
  }
}
