import type { orderStatusEnum } from "@/db/schema";

/**
 * نظرة عامة باللوحة (`/admin`) — منطق نقي: الفترات بأيام إسطنبول، الفروقات، وأيام الرسم.
 * تركيا UTC+3 طول السنة (بدون توقيت صيفي من 2016)، فبداية اليوم إزاحة ثابتة (متل جدولة البانر).
 */

type OrderStatus = (typeof orderStatusEnum.enumValues)[number];

export const OVERVIEW_RANGES = ["today", "week", "month"] as const;
export type OverviewRange = (typeof OVERVIEW_RANGES)[number];

export const RANGE_DAYS: Record<OverviewRange, number> = { today: 1, week: 7, month: 30 };

/** الرسم اليومي والأكثر مبيعاً: آخر 7 أيام (اليوم منها) مهما كانت الفترة */
export const CHART_DAYS = 7;
export const TOP_PRODUCTS_LIMIT = 5;
export const ACTIVITY_LIMIT = 6;

/** طلبات ما بتنحسب مبيعات: الملغى والمرتجع */
export const NOT_SALE_STATUSES: readonly OrderStatus[] = ["cancelled", "returned"];

const DAY_MS = 24 * 3_600_000;
const ISTANBUL_OFFSET_MS = 3 * 3_600_000;

type RawParams = Record<string, string | string[] | undefined>;

export function parseOverviewRange(params: RawParams): OverviewRange {
  const raw = Array.isArray(params.range) ? params.range[0] : params.range;
  return (OVERVIEW_RANGES as readonly string[]).includes(raw ?? "")
    ? (raw as OverviewRange)
    : "today";
}

/** يوم إسطنبول: "YYYY-MM-DD" */
export const istanbulDayKey = (date: Date) =>
  new Date(date.getTime() + ISTANBUL_OFFSET_MS).toISOString().slice(0, 10);

/** منتصف ليل إسطنبول لليوم اللي فيه `date` */
export const istanbulDayStart = (date: Date) => new Date(`${istanbulDayKey(date)}T00:00:00+03:00`);

/** ظهر يوم إسطنبول ← Date للعرض (اسم اليوم) بدون خطر حدود اليوم */
export const dayKeyToDate = (key: string) => new Date(`${key}T12:00:00+03:00`);

export type Period = { from: Date; to: Date };

/**
 * الفترة الحالية: من بداية أول يوم (اليوم، أو قبل 6 / 29 يوم) لحد هلق.
 * السابقة: نفس الطول قبلها بالضبط — «اليوم لحد الساعة 3» مقابل «مبارح لحد الساعة 3»،
 * حتى ما ينقارن يوم ناقص بيوم كامل.
 */
export function overviewPeriods(range: OverviewRange, now: Date) {
  const shift = RANGE_DAYS[range] * DAY_MS;
  const from = new Date(istanbulDayStart(now).getTime() - (RANGE_DAYS[range] - 1) * DAY_MS);
  return {
    current: { from, to: now },
    previous: { from: new Date(from.getTime() - shift), to: new Date(now.getTime() - shift) },
  } satisfies Record<string, Period>;
}

/** آخر `days` أيام إسطنبول (الأقدم أول، اليوم آخر) */
export function lastDayKeys(now: Date, days: number = CHART_DAYS): string[] {
  const today = istanbulDayStart(now).getTime();
  return Array.from({ length: days }, (_, i) =>
    istanbulDayKey(new Date(today - (days - 1 - i) * DAY_MS)),
  );
}

/** صفوف الـ DB (أيام فيها طلبات بس) ← كل الأيام، والناقص صفر */
export function fillDays<T extends { day: string }>(
  keys: string[],
  rows: T[],
  empty: (day: string) => T,
): T[] {
  const byDay = new Map(rows.map((r) => [r.day, r]));
  return keys.map((day) => byDay.get(day) ?? empty(day));
}

export type Totals = { salesTry: number; salesUsdCents: number; orders: number; paid: number };

export type Kpis = {
  salesTry: number;
  salesUsdCents: number;
  orders: number;
  /** ليرة صحيحة؛ 0 بدون طلبات */
  averageTry: number;
  /** نسبة مئوية صحيحة؛ null بدون طلبات */
  paidRate: number | null;
};

export function toKpis(t: Totals): Kpis {
  return {
    salesTry: t.salesTry,
    salesUsdCents: t.salesUsdCents,
    orders: t.orders,
    averageTry: t.orders ? Math.round(t.salesTry / t.orders) : 0,
    paidRate: t.orders ? Math.round((t.paid * 100) / t.orders) : null,
  };
}

/** فرق نسبي % (صحيح). null ← ما في أساس للمقارنة (السابق صفر) */
export function percentDelta(current: number, previous: number): number | null {
  if (previous === 0) return null;
  return Math.round(((current - previous) * 100) / previous);
}

export type KpiDeltas = {
  sales: number | null;
  /** فرق بالعدد */
  orders: number;
  average: number | null;
  /** فرق بالنقاط؛ null إذا وحدة من الفترتين بدون طلبات */
  paidRate: number | null;
};

export function kpiDeltas(current: Kpis, previous: Kpis): KpiDeltas {
  return {
    sales: percentDelta(current.salesTry, previous.salesTry),
    orders: current.orders - previous.orders,
    average: percentDelta(current.averageTry, previous.averageTry),
    paidRate:
      current.paidRate === null || previous.paidRate === null
        ? null
        : current.paidRate - previous.paidRate,
  };
}

/**
 * أعلى محور الرسم: أول رقم «مدوّر» (1 / 2 / 4 / 5 / 6 / 8 × 10ⁿ) ≥ أكبر قيمة — ونصّه مدوّر كمان
 * (خط النص بالرسم). صفر ← 1
 */
export function niceMax(value: number): number {
  if (value <= 0) return 1;
  const power = 10 ** Math.floor(Math.log10(value));
  const step = [1, 2, 4, 5, 6, 8, 10].find((m) => m * power >= value) ?? 10;
  return step * power;
}
