import { describe, expect, it } from "vitest";
import {
  formatDate,
  formatDateTime,
  formatDayHeading,
  formatIban,
  formatPhone,
  formatRelative,
  formatTry,
  formatUsdCents,
  formatWeekday,
} from "./format";

const ARABIC_INDIC_DIGITS = /[٠-٩۰-۹]/;

describe("formatDate / formatDateTime", () => {
  // طلب الساعة 00:30 بإسطنبول (UTC+3) = 21:30 UTC باليوم اللي قبل
  const lateNightOrder = new Date("2026-03-14T21:30:00Z");

  it("بيطلع بيوم إسطنبول مش يوم UTC", () => {
    expect(formatDate(lateNightOrder)).toContain("15");
    expect(formatDate(lateNightOrder)).not.toContain("14");
    expect(formatDate(lateNightOrder)).toContain("2026");
  });

  it("الساعة بتوقيت إسطنبول", () => {
    expect(formatDateTime(lateNightOrder)).toContain("12:30");
    expect(formatDateTime(lateNightOrder)).not.toContain("9:30");
  });

  it("أرقام لاتينية", () => {
    expect(formatDate(lateNightOrder)).not.toMatch(ARABIC_INDIC_DIGITS);
    expect(formatDateTime(lateNightOrder)).not.toMatch(ARABIC_INDIC_DIGITS);
  });
});

describe("formatWeekday / formatDayHeading", () => {
  // السبت 00:30 بإسطنبول = الجمعة 21:30 UTC
  const lateNight = new Date("2026-03-13T21:30:00Z");

  it("اسم يوم إسطنبول", () => {
    expect(formatWeekday(lateNight)).toBe("السبت");
    expect(formatDayHeading(lateNight)).toContain("السبت");
    expect(formatDayHeading(lateNight)).toContain("14");
    expect(formatDayHeading(lateNight)).not.toMatch(ARABIC_INDIC_DIGITS);
  });
});

describe("formatRelative", () => {
  const now = new Date("2026-03-15T12:00:00Z");

  it("بيختار الوحدة الأنسب", () => {
    expect(formatRelative(new Date("2026-03-15T09:00:00Z"), now)).toContain("3");
    expect(formatRelative(new Date("2026-03-15T09:00:00Z"), now)).toContain("ساع");
    expect(formatRelative(new Date("2026-03-14T12:00:00Z"), now)).toBe("أمس");
  });

  it("الماضي والمستقبل مختلفين", () => {
    const past = formatRelative(new Date("2026-03-15T11:50:00Z"), now);
    const future = formatRelative(new Date("2026-03-15T12:10:00Z"), now);
    expect(past).not.toBe(future);
    expect(past).not.toMatch(ARABIC_INDIC_DIGITS);
  });
});

describe("formatTry / formatUsdCents", () => {
  it("أرقام لاتينية، الليرة بدون كسور والدولار بكسرين", () => {
    expect(formatTry(1234)).toContain("1,234");
    expect(formatTry(1234)).not.toMatch(/[.٫]\d/);
    expect(formatUsdCents(1999)).toContain("19.99");
    expect(formatTry(1234)).not.toMatch(ARABIC_INDIC_DIGITS);
  });
});

describe("formatPhone", () => {
  it("بيقسّم الرقم التركي بمسافات", () => {
    expect(formatPhone("+905321234567")).toBe("+90 532 123 45 67");
  });

  it("قيمة مش رقم بترجع كما هي", () => {
    expect(formatPhone("abc")).toBe("abc");
  });
});

describe("formatIban", () => {
  it("مجموعات من 4 بدون فراغ بالآخر", () => {
    expect(formatIban("tr33 0006100519786457841326")).toBe("TR33 0006 1005 1978 6457 8413 26");
    expect(formatIban("TR330006")).toBe("TR33 0006");
  });
});
