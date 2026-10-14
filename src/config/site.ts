/** ثوابت تقنية للموقع. اسم المتجر وبيانات التواصل من الإعدادات (store_profile)، مش من هون */

export const locales = ["ar", "tr", "en"] as const;
export type Locale = (typeof locales)[number];

/** اللغات المفعّلة حالياً — tr و en لاحقاً */
export const enabledLocales = ["ar"] as const satisfies readonly Locale[];

export const defaultLocale = "ar" satisfies Locale;

export const supportedCurrencies = ["TRY", "USD"] as const;
export type Currency = (typeof supportedCurrencies)[number];

/** كل التواريخ بتنعرض بتوقيت إسطنبول، مهما كان توقيت السيرفر أو المتصفح */
export const timeZone = "Europe/Istanbul";

/** اللغات اللي بتنكتب من اليمين لليسار — `dir` على `<html>` منها */
export const rtlLocales = ["ar"] as const satisfies readonly Locale[];

export function localeDir(locale: string): "rtl" | "ltr" {
  return (rtlLocales as readonly string[]).includes(locale) ? "rtl" : "ltr";
}
