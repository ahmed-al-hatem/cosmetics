import { AppError } from "@/utils/app-error";

/** أكواد أخطاء الحساب (نقي: الواجهة واختبار ar.json بيستوردوه بدون @/db) */
export const ACCOUNT_ERROR_CODES = [
  "ADDRESS_NOT_FOUND",
  "ADDRESS_LIMIT",
  "DISTRICT_MISMATCH",
] as const;
export type AccountErrorCode = (typeof ACCOUNT_ERROR_CODES)[number];

/** ADDRESS_NOT_FOUND = مش موجود أو لزبون تاني (نفس الكود — ما منكشف عناوين غيرك) */
export class AccountError extends AppError<AccountErrorCode> {}

/** أقصى عدد عناوين بالحساب (الحفظ من الـ checkout بيتخطّى الحفظ عند الحد) */
export const MAX_ADDRESSES = 10;
