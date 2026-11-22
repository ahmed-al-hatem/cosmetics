import { AppError } from "@/utils/app-error";

/**
 * صفحات المحتوى (نقي).
 * - `PAGE_NOT_FOUND`: الصفحة انحذفت (أدمن تاني).
 * - `PAGE_SLUG_TAKEN`: في صفحة تانية بنفس الرابط.
 * - `PAGE_CONSENT_REQUIRED`: عقد البيع عن بعد و KVKK مربوطين بموافقة الـ checkout — ما بيتوقفوا.
 * - `PAGE_SYSTEM`: صفحة نظام (قانونية) — ما بتنحذف وما بيتغيّر رابطها.
 * - `PAGE_EMPTY`: ما في نص للنشر.
 */
export const CONTENT_ERROR_CODES = [
  "PAGE_NOT_FOUND",
  "PAGE_SLUG_TAKEN",
  "PAGE_CONSENT_REQUIRED",
  "PAGE_SYSTEM",
  "PAGE_EMPTY",
] as const;
export type ContentErrorCode = (typeof CONTENT_ERROR_CODES)[number];

export class ContentError extends AppError<ContentErrorCode> {}
