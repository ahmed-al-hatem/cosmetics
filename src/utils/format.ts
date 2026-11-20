import { parsePhoneNumberFromString } from "libphonenumber-js";
import { timeZone } from "@/config/site";

/**
 * كل التنسيق للعرض من هون: أرقام لاتينية (‏١٢٣ ← 123) حتى بالواجهة العربية،
 * والتواريخ دايماً بتوقيت إسطنبول (`timeZone` صريح بكل formatter)، مهما كان
 * توقيت السيرفر (UTC على Vercel) أو المتصفح. ممنوع `toLocaleString` برا هالملف.
 */
const LOCALE = "ar-u-nu-latn";

const tryFormatter = new Intl.NumberFormat(LOCALE, {
  style: "currency",
  currency: "TRY",
  maximumFractionDigits: 0,
});

const usdFormatter = new Intl.NumberFormat(LOCALE, {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
});

export const formatTry = (amount: number) => tryFormatter.format(amount);
export const formatUsdCents = (cents: number) => usdFormatter.format(cents / 100);

const dateFormatter = new Intl.DateTimeFormat(LOCALE, {
  timeZone,
  year: "numeric",
  month: "long",
  day: "numeric",
});

const dateTimeFormatter = new Intl.DateTimeFormat(LOCALE, {
  timeZone,
  year: "numeric",
  month: "long",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

/** "15 مارس 2026" (يوم إسطنبول، مش يوم UTC) */
export const formatDate = (date: Date) => dateFormatter.format(date);

/** التاريخ والساعة بتوقيت إسطنبول */
export const formatDateTime = (date: Date) => dateTimeFormatter.format(date);

const weekdayFormatter = new Intl.DateTimeFormat(LOCALE, { timeZone, weekday: "long" });

const dayHeadingFormatter = new Intl.DateTimeFormat(LOCALE, {
  timeZone,
  weekday: "long",
  day: "numeric",
  month: "long",
});

/** "الجمعة" (يوم إسطنبول) */
export const formatWeekday = (date: Date) => weekdayFormatter.format(date);

/** "الجمعة، 20 نوفمبر" (يوم إسطنبول) */
export const formatDayHeading = (date: Date) => dayHeadingFormatter.format(date);

const relativeFormatter = new Intl.RelativeTimeFormat(LOCALE, { numeric: "auto" });

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["year", 365 * 24 * 3600],
  ["month", 30 * 24 * 3600],
  ["week", 7 * 24 * 3600],
  ["day", 24 * 3600],
  ["hour", 3600],
  ["minute", 60],
  ["second", 1],
];

/** "قبل 3 ساعات" / "بعد يومين". `now` قابل للتمرير (اختبارات، ومنع hydration mismatch) */
export function formatRelative(date: Date, now: Date = new Date()): string {
  const seconds = (date.getTime() - now.getTime()) / 1000;
  const [unit, size] = UNITS.find(([, s]) => Math.abs(seconds) >= s) ?? ["second", 1];
  return relativeFormatter.format(Math.round(seconds / size), unit);
}

/**
 * هاتف E.164 للعرض: "+905321234567" ← "+90 532 123 45 67". قيمة غير صالحة بترجع كما هي.
 * بالواجهة دايماً داخل `dir="ltr"` (rtl-ui §3).
 */
export function formatPhone(e164: string): string {
  return parsePhoneNumberFromString(e164)?.formatInternational() ?? e164;
}

/**
 * IBAN للعرض: "TR330006100519786457841326" ← "TR33 0006 1005 1978 6457 8413 26".
 * النسخ بياخد القيمة الأصلية بدون فراغات. بالواجهة داخل `dir="ltr"`.
 */
export function formatIban(iban: string): string {
  return iban
    .replace(/\s+/g, "")
    .toUpperCase()
    .replace(/(.{4})(?=.)/g, "$1 ");
}
