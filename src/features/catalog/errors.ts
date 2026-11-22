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

/**
 * تصنيفات اللوحة (جلسة 8.3). `CATEGORY_THIRD_LEVEL`: الأب نفسه تصنيف فرعي، أو التصنيف إله أبناء
 * وانطلب ينحط تحت أب. `CATEGORY_HAS_PRODUCTS`: تصنيف فيه منتجات مباشرة ما بياخد أبناء (المنتج
 * لازم يكون بتصنيف أخير — انقل منتجاته لتصنيف فرعي أول).
 */
export const CATEGORY_ERROR_CODES = [
  "CATEGORY_NOT_FOUND",
  "CATEGORY_SLUG_TAKEN",
  "CATEGORY_PARENT_INVALID",
  "CATEGORY_THIRD_LEVEL",
  "CATEGORY_HAS_PRODUCTS",
] as const;
export type CategoryErrorCode = (typeof CATEGORY_ERROR_CODES)[number];

export class CategoryError extends AppError<CategoryErrorCode> {}

/** ماركات اللوحة. `BRAND_IN_USE`: ماركة عليها منتجات (حتى المؤرشفة) ما بتنحذف */
export const BRAND_ERROR_CODES = ["BRAND_NOT_FOUND", "BRAND_SLUG_TAKEN", "BRAND_IN_USE"] as const;
export type BrandErrorCode = (typeof BRAND_ERROR_CODES)[number];

export class BrandError extends AppError<BrandErrorCode> {}

/**
 * استيراد Excel (جلسة 8.7) — أخطاء الملف كله (مشاكل الصفوف بـ `IMPORT_PROBLEMS`، `import.ts`).
 * `IMPORT_CHANGED`: المتجر أو الملف تغيّر بين الفحص والاستيراد (الأدمن التاني عدّل، أو رمز انضاف) —
 * افحص الملف من جديد. `IMPORT_NOTHING`: ولا صف جاهز.
 */
export const IMPORT_ERROR_CODES = [
  "IMPORT_FILE_EMPTY",
  "IMPORT_FILE_TOO_LARGE",
  "IMPORT_FILE_INVALID",
  "IMPORT_TOO_MANY_ROWS",
  "IMPORT_MISSING_COLUMNS",
  "IMPORT_NO_ROWS",
  "IMPORT_CHANGED",
  "IMPORT_NOTHING",
] as const;
export type ImportErrorCode = (typeof IMPORT_ERROR_CODES)[number];

export class ImportError extends AppError<ImportErrorCode> {}

/**
 * مساعد الكتابة بفورم المنتج. `AI_NOT_CONFIGURED`: متغيرات `AI_*` ناقصة. `AI_NEEDS_NOTES`: تنسيق
 * المكونات بده نص بالحقل. `AI_FAILED`: المزوّد رفض/انقطع/رد فاضي (التفاصيل بالسجل بس).
 */
export const AI_COPY_ERROR_CODES = [
  "AI_NOT_CONFIGURED",
  "AI_NEEDS_NOTES",
  "AI_RATE_LIMITED",
  "AI_BUSY",
  "AI_TIMEOUT",
  "AI_INCOMPLETE",
  "AI_MODEL_NOT_FOUND",
  "AI_FAILED",
] as const;
export type AiCopyErrorCode = (typeof AI_COPY_ERROR_CODES)[number];

export class AiCopyError extends AppError<AiCopyErrorCode> {}
