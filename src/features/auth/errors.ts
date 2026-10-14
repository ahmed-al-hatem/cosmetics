import { AppError } from "@/utils/app-error";

/** أكواد الأخطاء (نقي: الواجهة واختبار ar.json بيستوردوه بدون @/db) */

export const AUTH_ERROR_CODES = ["UNAUTHORIZED", "FORBIDDEN"] as const;
export type AuthErrorCode = (typeof AUTH_ERROR_CODES)[number];

/** UNAUTHORIZED = ما في جلسة، FORBIDDEN = في جلسة بس مش أدمن (أو محظور) */
export class AuthError extends AppError<AuthErrorCode> {}
