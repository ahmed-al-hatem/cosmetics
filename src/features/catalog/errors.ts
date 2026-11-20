import { AppError } from "@/utils/app-error";

/** أكواد الأخطاء (نقي: الواجهة واختبار ar.json بيستوردوه بدون @/db) */

export const IMAGE_ERROR_CODES = [
  "IMAGE_EMPTY",
  "IMAGE_TOO_LARGE",
  "IMAGE_TYPE_NOT_ALLOWED",
  "IMAGE_INVALID",
] as const;
export type ImageErrorCode = (typeof IMAGE_ERROR_CODES)[number];

export class ImageError extends AppError<ImageErrorCode> {}

/** حفظ منتج من اللوحة. `STOCK_CHANGED`: المخزون تغيّر (طلب انشحن) بعد ما انفتح الفورم */
export const PRODUCT_ERROR_CODES = [
  "PRODUCT_NOT_FOUND",
  "CATEGORY_INVALID",
  "BRAND_INVALID",
  "PRODUCT_IMAGE_INVALID",
  "STOCK_CHANGED",
  "STOCK_BELOW_RESERVED",
  "EXPIRY_NEEDS_STOCK",
] as const;
export type ProductErrorCode = (typeof PRODUCT_ERROR_CODES)[number];

export class ProductError extends AppError<ProductErrorCode> {}
