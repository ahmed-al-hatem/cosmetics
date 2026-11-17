import { RECEIPT_MAX_BYTES } from "@/utils/file-type";

/**
 * ضغط صورة إشعار الحوالة بالمتصفح قبل الرفع (بدون مكتبة: canvas).
 * صورة الموبايل ممكن تكون 6–12 ميغابايت؛ حد الرفع 4 (حد Vercel للـ body). الصورة بتنرسم من
 * جديد كـ JPEG ← بتصغر، والـ EXIF (الموقع GPS) بينشال. الاتجاه من الـ EXIF قبل ما ينشال.
 * PDF ما بينضغط — بيتفحص حجمه بس.
 */

/** المحاولات بالترتيب: أطول ضلع + الجودة. النص بالإشعار بيضل مقروء حتى بأصغرها */
const ATTEMPTS = [
  { edge: 2000, quality: 0.82 },
  { edge: 1600, quality: 0.75 },
  { edge: 1280, quality: 0.7 },
] as const;

/** مقاس جديد بنفس النسبة، أطول ضلع ≤ max، بدون تكبير */
export function fitWithin(
  width: number,
  height: number,
  max: number,
): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

export type PreparedReceipt =
  | { ok: true; file: File }
  | { ok: false; code: "FILE_EMPTY" | "FILE_TOO_LARGE" | "FILE_TYPE_NOT_ALLOWED" };

/** يجهّز الملف للرفع. الفحص الحقيقي (magic bytes، الحجم) بالسيرفر */
export async function prepareReceiptFile(file: File): Promise<PreparedReceipt> {
  if (file.size === 0) return { ok: false, code: "FILE_EMPTY" };

  if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) {
    return file.size > RECEIPT_MAX_BYTES
      ? { ok: false, code: "FILE_TOO_LARGE" }
      : { ok: true, file };
  }

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    // المتصفح ما قدر يقرأها: صغيرة ← خليه السيرفر يقرر نوعها، كبيرة ← ما في أمل
    if (file.size > RECEIPT_MAX_BYTES) return { ok: false, code: "FILE_TOO_LARGE" };
    return file.type.startsWith("image/")
      ? { ok: true, file }
      : { ok: false, code: "FILE_TYPE_NOT_ALLOWED" };
  }

  try {
    for (const { edge, quality } of ATTEMPTS) {
      const blob = await drawJpeg(bitmap, edge, quality);
      if (blob && blob.size <= RECEIPT_MAX_BYTES) {
        return { ok: true, file: new File([blob], "receipt.jpg", { type: "image/jpeg" }) };
      }
    }
  } finally {
    bitmap.close();
  }
  return { ok: false, code: "FILE_TOO_LARGE" };
}

function drawJpeg(bitmap: ImageBitmap, edge: number, quality: number): Promise<Blob | null> {
  const { width, height } = fitWithin(bitmap.width, bitmap.height, edge);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return Promise.resolve(null);
  // خلفية بيضا: PNG شفاف بيصير أسود بالـ JPEG
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(bitmap, 0, 0, width, height);
  return new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
}
