import { AppError } from "@/utils/app-error";

/**
 * إعدادات المساعد (نقي). `AI_TEST_LIMITED`: اختبار الاتصال محدود (طلب حقيقي بيكلّف).
 * `AI_KEY_NOT_SET`: «احذف المفتاح» وما في مفتاح محفوظ باللوحة.
 */
export const AI_SETTINGS_ERROR_CODES = ["AI_TEST_LIMITED", "AI_KEY_NOT_SET"] as const;
export type AiSettingsErrorCode = (typeof AI_SETTINGS_ERROR_CODES)[number];

export class AiSettingsError extends AppError<AiSettingsErrorCode> {}
