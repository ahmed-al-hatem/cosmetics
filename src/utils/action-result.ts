import { ZodError } from "zod";
import { AppError } from "./app-error";

/** أكواد بيرجّعها أي action، فوق أكواد الـ feature */
export const COMMON_ERROR_CODES = ["INVALID_INPUT", "BOT_CHECK_FAILED", "UNKNOWN"] as const;
export type CommonErrorCode = (typeof COMMON_ERROR_CODES)[number];

/**
 * نتيجة كل server action. الواجهة بتعرض `errors.<code>` من messages/ar.json،
 * و `fieldErrors` جنب الحقول (المفتاح = مسار الحقل "customer.phone").
 * `details` بس للأخطاء المعروفة (مثلاً OUT_OF_STOCK.details.outOfStock لتحديث السلة).
 */
export type ActionResult<T = void, C extends string = string> =
  | { ok: true; data: T }
  | {
      ok: false;
      code: C;
      message?: string;
      fieldErrors?: Record<string, string>;
      details?: unknown;
    };

type Failure<C extends string> = Extract<ActionResult<never, C>, { ok: false }>;

/** أول رسالة لكل حقل. رسائل Zod عربية (i18n/zod)، والمخصصة مفاتيح `validation.*` */
function toFieldErrors(error: ZodError): Record<string, string> {
  const fieldErrors: Record<string, string> = {};
  for (const issue of error.issues) {
    const path = issue.path.map(String).join(".");
    fieldErrors[path] ??= issue.message;
  }
  return fieldErrors;
}

/**
 * أي خطأ ← فشل موحّد. المعروف (AppError) بيرجع بكوده، و Zod ← INVALID_INPUT.
 * غير هيك ← UNKNOWN: بينطبع بالسيرفر، وما بيوصل منه شي للزبون.
 */
export function toActionResult<C extends string = string>(
  error: unknown,
): Failure<C | CommonErrorCode> {
  if (error instanceof AppError) {
    return error.details === undefined
      ? { ok: false, code: error.code as C }
      : { ok: false, code: error.code as C, details: error.details };
  }
  if (error instanceof ZodError) {
    return { ok: false, code: "INVALID_INPUT", fieldErrors: toFieldErrors(error) };
  }
  console.error(error);
  return { ok: false, code: "UNKNOWN" };
}
