import { describe, expect, it } from "vitest";
import {
  fillDays,
  istanbulDayKey,
  istanbulDayStart,
  kpiDeltas,
  lastDayKeys,
  niceMax,
  overviewPeriods,
  parseOverviewRange,
  percentDelta,
  toKpis,
} from "./overview";

describe("parseOverviewRange", () => {
  it("قيمة صالحة ← هي، غير هيك ← today", () => {
    expect(parseOverviewRange({ range: "week" })).toBe("week");
    expect(parseOverviewRange({ range: ["month", "week"] })).toBe("month");
    expect(parseOverviewRange({ range: "year" })).toBe("today");
    expect(parseOverviewRange({})).toBe("today");
  });
});

describe("أيام إسطنبول", () => {
  it("بعد منتصف ليل إسطنبول (21:30 UTC) ← اليوم التالي", () => {
    const d = new Date("2026-11-17T21:30:00Z"); // 00:30 إسطنبول، 18 نوفمبر
    expect(istanbulDayKey(d)).toBe("2026-11-18");
    expect(istanbulDayStart(d).toISOString()).toBe("2026-11-17T21:00:00.000Z");
  });

  it("قبل منتصف ليل إسطنبول ← نفس اليوم", () => {
    expect(istanbulDayKey(new Date("2026-11-17T20:59:59Z"))).toBe("2026-11-17");
  });

  it("lastDayKeys ← 7 أيام، اليوم آخر واحد، عبر حدود الشهر", () => {
    expect(lastDayKeys(new Date("2026-12-02T10:00:00Z"))).toEqual([
      "2026-11-26",
      "2026-11-27",
      "2026-11-28",
      "2026-11-29",
      "2026-11-30",
      "2026-12-01",
      "2026-12-02",
    ]);
  });

  it("fillDays ← الأيام الناقصة صفر وبالترتيب", () => {
    const rows = [{ day: "2026-11-02", n: 5 }];
    expect(fillDays(["2026-11-01", "2026-11-02"], rows, (day) => ({ day, n: 0 }))).toEqual([
      { day: "2026-11-01", n: 0 },
      { day: "2026-11-02", n: 5 },
    ]);
  });
});

describe("overviewPeriods", () => {
  const now = new Date("2026-11-20T12:00:00Z"); // 15:00 إسطنبول

  it("today ← من منتصف ليل إسطنبول لهلق، مقابل مبارح لنفس الساعة", () => {
    const p = overviewPeriods("today", now);
    expect(p.current.from.toISOString()).toBe("2026-11-19T21:00:00.000Z");
    expect(p.current.to).toBe(now);
    expect(p.previous.from.toISOString()).toBe("2026-11-18T21:00:00.000Z");
    expect(p.previous.to.toISOString()).toBe("2026-11-19T12:00:00.000Z");
  });

  it("week ← 7 أيام باليوم، والسابقة 7 قبلها", () => {
    const p = overviewPeriods("week", now);
    expect(p.current.from.toISOString()).toBe("2026-11-13T21:00:00.000Z");
    expect(p.previous.from.toISOString()).toBe("2026-11-06T21:00:00.000Z");
    expect(p.previous.to.toISOString()).toBe("2026-11-13T12:00:00.000Z");
  });

  it("month ← 30 يوم", () => {
    const p = overviewPeriods("month", now);
    expect(p.current.from.toISOString()).toBe("2026-10-21T21:00:00.000Z");
  });
});

describe("KPIs", () => {
  it("المتوسط بالليرة الصحيحة ونسبة الدفع", () => {
    expect(toKpis({ salesTry: 1000, salesUsdCents: 2000, orders: 3, paid: 2 })).toEqual({
      salesTry: 1000,
      salesUsdCents: 2000,
      orders: 3,
      averageTry: 333,
      paidRate: 67,
    });
  });

  it("بدون طلبات ← متوسط صفر ونسبة null", () => {
    expect(toKpis({ salesTry: 0, salesUsdCents: 0, orders: 0, paid: 0 })).toMatchObject({
      averageTry: 0,
      paidRate: null,
    });
  });

  it("percentDelta ← السابق صفر = null", () => {
    expect(percentDelta(124, 100)).toBe(24);
    expect(percentDelta(96, 100)).toBe(-4);
    expect(percentDelta(5, 0)).toBeNull();
  });

  it("kpiDeltas ← الطلبات بالعدد ونسبة الدفع بالنقاط", () => {
    const cur = toKpis({ salesTry: 1240, salesUsdCents: 0, orders: 4, paid: 3 });
    const prev = toKpis({ salesTry: 1000, salesUsdCents: 0, orders: 2, paid: 1 });
    expect(kpiDeltas(cur, prev)).toEqual({ sales: 24, orders: 2, average: -38, paidRate: 25 });
    const none = toKpis({ salesTry: 0, salesUsdCents: 0, orders: 0, paid: 0 });
    expect(kpiDeltas(cur, none)).toEqual({ sales: null, orders: 4, average: null, paidRate: null });
  });
});

describe("niceMax", () => {
  it.each([
    [0, 1],
    [7, 8],
    [7400, 8000],
    [8000, 8000],
    [8001, 10000],
    [1200, 2000],
    [33_000, 40_000],
  ])("%d ← %d", (value, max) => {
    expect(niceMax(value)).toBe(max);
  });
});
