/**
 * جدولة بانر الرئيسية (نقي — الفورم والسيرفر والاختبارات).
 * الأدمن بيكتب الوقت بتوقيت إسطنبول (`datetime-local`: "2026-12-01T09:00")، وبينحفظ ISO بالـ UTC.
 * تركيا UTC+3 طول السنة (بدون توقيت صيفي من 2016)، فالتحويل إزاحة ثابتة.
 */

const ISTANBUL_OFFSET_MS = 3 * 60 * 60 * 1000;
const LOCAL_INPUT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

/** "2026-12-01T09:00" (إسطنبول) ← "2026-12-01T06:00:00.000Z". null ← شكل غلط */
export function istanbulInputToIso(value: string): string | null {
  if (!LOCAL_INPUT.test(value)) return null;
  const date = new Date(`${value}:00+03:00`);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** ISO ← قيمة `datetime-local` بتوقيت إسطنبول ("" لـ null) */
export function isoToIstanbulInput(iso: string | null | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Date(date.getTime() + ISTANBUL_OFFSET_MS).toISOString().slice(0, 16);
}

export type BannerScheduleState = "live" | "scheduled" | "ended";

/** البانر بالجدولة بهاللحظة: قبل البداية / ضمنها / بعد النهاية */
export function bannerScheduleState(
  banner: { startsAt?: string | null; endsAt?: string | null },
  now: Date,
): BannerScheduleState {
  const t = now.getTime();
  if (banner.startsAt && t < new Date(banner.startsAt).getTime()) return "scheduled";
  if (banner.endsAt && t >= new Date(banner.endsAt).getTime()) return "ended";
  return "live";
}
