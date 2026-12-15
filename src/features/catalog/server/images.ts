import "server-only";
import { randomUUID } from "node:crypto";
import sharp, { type OutputInfo } from "sharp";
import { getStorage } from "@/lib/storage";
import { detectFileType } from "@/utils/file-type";
import { ImageError } from "@/features/catalog/errors";
import { PRODUCT_IMAGE_MAX_BYTES, PRODUCT_IMAGE_MAX_DIMENSION } from "@/features/catalog/constants";
import { generateVariantsLater } from "./image-variants";

export type ProcessedImage = { storageKey: string; width: number; height: number };

/**
 * صورة منتج ← WebP على الـ bucket العام، والنتيجة بتنحفظ بـ product_images.
 * `productId` = null: منتج جديد لسا ما انحفظ (اللوحة بترفع الصورة لحظة اختيارها) ← `products/new/…`.
 * النوع من magic bytes بس. `.rotate()` بيطبّق اتجاه الـ EXIF، والناتج بدون أي metadata
 * (sharp ما بينسخ EXIF/GPS/ICC إلا مع withMetadata/keepExif — ما منستدعيهم).
 */
export async function processProductImage(
  bytes: Uint8Array,
  productId: number | null,
): Promise<ProcessedImage> {
  return processPublicImage(bytes, `products/${productId ?? "new"}`);
}

/** صورة بانر الرئيسية (لوحة الإعدادات) ← `banners/<uuid>.webp`، بنفس قواعد صور المنتجات */
export function processBannerImage(bytes: Uint8Array): Promise<ProcessedImage> {
  return processPublicImage(bytes, "banners");
}

/** صورة التصنيف (مربعات الرئيسية) ← `categories/<uuid>.webp` */
export function processCategoryImage(bytes: Uint8Array): Promise<ProcessedImage> {
  return processPublicImage(bytes, "categories");
}

/** شعار الماركة (صفحة الماركة) ← `brands/<uuid>.webp` — الشفافية بتضل (WebP فيه alpha) */
export function processBrandLogo(bytes: Uint8Array): Promise<ProcessedImage> {
  return processPublicImage(bytes, "brands");
}

/**
 * صورة بالـ bucket العام: ≤ 4MB، JPEG/PNG/WebP، ضمن 1600×1600، WebP q80 بدون metadata.
 * بعد الأصلية: النسخ المصغّرة بالخلفية (`after()` — لازم جوا request، يعني من server action).
 * الرد ونتيجته متل ما هني؛ شعارات الماركات ما إلها نسخ.
 */
async function processPublicImage(bytes: Uint8Array, prefix: string): Promise<ProcessedImage> {
  if (bytes.length === 0) throw new ImageError("IMAGE_EMPTY");
  if (bytes.length > PRODUCT_IMAGE_MAX_BYTES) throw new ImageError("IMAGE_TOO_LARGE");
  const type = detectFileType(bytes);
  if (!type || type.mime === "application/pdf") throw new ImageError("IMAGE_TYPE_NOT_ALLOWED");

  let output: { data: Buffer; info: OutputInfo };
  try {
    output = await sharp(bytes)
      .rotate()
      .resize(PRODUCT_IMAGE_MAX_DIMENSION, PRODUCT_IMAGE_MAX_DIMENSION, {
        fit: "inside",
        withoutEnlargement: true,
      })
      .webp({ quality: 80 })
      .toBuffer({ resolveWithObject: true });
  } catch {
    // الـ header صح بس المحتوى تالف أو مقطوع
    throw new ImageError("IMAGE_INVALID");
  }

  const storageKey = `${prefix}/${randomUUID()}.webp`;
  await getStorage().put("public", storageKey, output.data, "image/webp");
  generateVariantsLater(storageKey, output.data);
  return { storageKey, width: output.info.width, height: output.info.height };
}
