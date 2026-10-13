import { RECEIPT_FILE_ERROR_CODES } from "@/utils/file-type";

/** أكواد الأخطاء (نقي: الواجهة واختبار ar.json بيستوردوه بدون @/db) */

export const RECEIPT_ERROR_CODES = [
  ...RECEIPT_FILE_ERROR_CODES,
  "ORDER_NOT_FOUND",
  "NOT_BANK_TRANSFER",
  "NOT_AWAITING_PAYMENT",
  "RECEIPT_UNDER_REVIEW",
  "RATE_LIMITED",
  "RECEIPT_NOT_FOUND",
  "ALREADY_REVIEWED",
  "REASON_REQUIRED",
  "FORBIDDEN",
] as const;
export type ReceiptErrorCode = (typeof RECEIPT_ERROR_CODES)[number];
