import { AppError } from "@/utils/app-error";

/**
 * لوحة الإعدادات (نقي).
 * - `BANK_ACCOUNT_NOT_FOUND`: الحساب انحذف من أدمن تاني.
 * - `TELEGRAM_NOT_CONFIGURED`: `TELEGRAM_BOT_TOKEN` مش مضبوط بالسيرفر.
 * - `TELEGRAM_FAILED`: تيليجرام رفض الرسالة (chat id غلط، أو البوت مش بالمجموعة).
 * - `EMAIL_NOT_CONFIGURED`: Resend مش مضبوط ← رابط إعادة التعيين ما بينبعت.
 * - `ADMIN_NOT_FOUND`: الحساب مش أدمن فعّال. `ADMIN_SELF`: لحسابك استخدم «نسيت كلمة السر».
 */
export const SETTINGS_ERROR_CODES = [
  "BANK_ACCOUNT_NOT_FOUND",
  "TELEGRAM_NOT_CONFIGURED",
  "TELEGRAM_FAILED",
  "EMAIL_NOT_CONFIGURED",
  "ADMIN_NOT_FOUND",
  "ADMIN_SELF",
] as const;
export type SettingsErrorCode = (typeof SETTINGS_ERROR_CODES)[number];

export class SettingsError extends AppError<SettingsErrorCode> {}
