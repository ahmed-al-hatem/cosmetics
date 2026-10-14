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
