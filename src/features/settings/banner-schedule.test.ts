import { describe, expect, it } from "vitest";
import { bannerScheduleState, istanbulInputToIso, isoToIstanbulInput } from "./banner-schedule";

describe("جدولة البانر", () => {
  it("إسطنبول ← UTC ورجوع", () => {
    expect(istanbulInputToIso("2026-12-01T09:00")).toBe("2026-12-01T06:00:00.000Z");
    expect(isoToIstanbulInput("2026-12-01T06:00:00.000Z")).toBe("2026-12-01T09:00");
    // بعد نص الليل بالـ UTC بيصير اليوم الجاي بإسطنبول
    expect(isoToIstanbulInput("2026-12-31T22:30:00.000Z")).toBe("2027-01-01T01:30");
  });

  it("شكل غلط ← null / فاضي", () => {
    expect(istanbulInputToIso("2026-12-01")).toBeNull();
    expect(istanbulInputToIso("2026-13-40T99:99")).toBeNull();
    expect(isoToIstanbulInput(null)).toBe("");
    expect(isoToIstanbulInput("nope")).toBe("");
  });

  it("الحالة: قبل / ضمن / بعد (النهاية مش داخلة)", () => {
    const b = { startsAt: "2026-12-01T06:00:00.000Z", endsAt: "2026-12-08T06:00:00.000Z" };
    expect(bannerScheduleState(b, new Date("2026-11-30T23:00:00Z"))).toBe("scheduled");
    expect(bannerScheduleState(b, new Date("2026-12-01T06:00:00Z"))).toBe("live");
    expect(bannerScheduleState(b, new Date("2026-12-08T06:00:00Z"))).toBe("ended");
    expect(bannerScheduleState({}, new Date())).toBe("live");
  });
});
