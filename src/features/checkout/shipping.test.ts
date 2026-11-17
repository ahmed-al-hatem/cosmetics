import { describe, expect, it } from "vitest";
import {
  calcShippingUsdCents,
  calcTotalDesi,
  quoteCartShipping,
  ShippingError,
  type ShippingRate,
} from "./shipping";

const rates: ShippingRate[] = [
  { desiMin: 0, desiMax: 2, priceUsdCents: 300 },
  { desiMin: 2.01, desiMax: 5, priceUsdCents: 450 },
  { desiMin: 5.01, desiMax: null, priceUsdCents: 700 },
];

const table = { mode: "table" as const, defaultDesi: 1, freeShippingThresholdUsdCents: null };

describe("calcTotalDesi", () => {
  it("يستخدم القيمة الافتراضية للمنتج بدون desi", () => {
    expect(
      calcTotalDesi(
        [
          { desi: 0.5, quantity: 2 },
          { desi: null, quantity: 1 },
        ],
        1,
      ),
    ).toBe(2);
  });
});

describe("calcShippingUsdCents", () => {
  it("يختار الشريحة الصحيحة", () => {
    expect(
      calcShippingUsdCents({
        totalDesi: 1.5,
        subtotalUsdCents: 1000,
        config: table,
        zoneRates: rates,
      }),
    ).toBe(300);
    expect(
      calcShippingUsdCents({
        totalDesi: 4,
        subtotalUsdCents: 1000,
        config: table,
        zoneRates: rates,
      }),
    ).toBe(450);
    expect(
      calcShippingUsdCents({
        totalDesi: 30,
        subtotalUsdCents: 1000,
        config: table,
        zoneRates: rates,
      }),
    ).toBe(700);
  });

  it("شحن مجاني فوق الحد", () => {
    const config = { ...table, freeShippingThresholdUsdCents: 5000 };
    expect(
      calcShippingUsdCents({ totalDesi: 4, subtotalUsdCents: 5000, config, zoneRates: rates }),
    ).toBe(0);
    expect(
      calcShippingUsdCents({ totalDesi: 4, subtotalUsdCents: 4999, config, zoneRates: rates }),
    ).toBe(450);
  });

  it("سعر ثابت", () => {
    const config = { ...table, mode: "flat" as const, flatRateUsdCents: 350 };
    expect(
      calcShippingUsdCents({ totalDesi: 99, subtotalUsdCents: 100, config, zoneRates: [] }),
    ).toBe(350);
  });

  it("يرفض لما ما في شريحة", () => {
    expect(() =>
      calcShippingUsdCents({ totalDesi: 1, subtotalUsdCents: 100, config: table, zoneRates: [] }),
    ).toThrow(ShippingError);
  });
});

describe("quoteCartShipping", () => {
  const flat = { mode: "flat" as const, defaultDesi: 1, flatRateUsdCents: 500 };

  it("بدون حد ووضع الجدول ← الأجرة حسب الولاية (null)", () => {
    expect(quoteCartShipping({ subtotalUsdCents: 10_000, config: table })).toEqual({
      freeThresholdUsdCents: null,
      free: false,
      remainingUsdCents: null,
      progressPercent: null,
      feeUsdCents: null,
    });
  });

  it("تحت الحد ← الباقي والتقدم (للأسفل، وما بيوصل 100 قبل الحد)", () => {
    const config = { ...table, freeShippingThresholdUsdCents: 3000 };
    expect(quoteCartShipping({ subtotalUsdCents: 1000, config })).toMatchObject({
      free: false,
      remainingUsdCents: 2000,
      progressPercent: 33,
      feeUsdCents: null,
    });
    expect(quoteCartShipping({ subtotalUsdCents: 2999, config }).progressPercent).toBe(99);
  });

  it("عند الحد بالضبط ← مجاني، نفس مقارنة calcShippingUsdCents", () => {
    const config = { ...flat, freeShippingThresholdUsdCents: 3000 };
    const quote = quoteCartShipping({ subtotalUsdCents: 3000, config });
    expect(quote).toMatchObject({ free: true, remainingUsdCents: 0, progressPercent: 100 });
    expect(quote.feeUsdCents).toBe(
      calcShippingUsdCents({ totalDesi: 1, subtotalUsdCents: 3000, config, zoneRates: [] }),
    );
  });

  it("الوضع الثابت تحت الحد ← الأجرة الثابتة متل calcShippingUsdCents", () => {
    const config = { ...flat, freeShippingThresholdUsdCents: 3000 };
    const quote = quoteCartShipping({ subtotalUsdCents: 100, config });
    expect(quote.feeUsdCents).toBe(500);
    expect(quote.feeUsdCents).toBe(
      calcShippingUsdCents({ totalDesi: 1, subtotalUsdCents: 100, config, zoneRates: [] }),
    );
  });

  it("الوضع الثابت بدون أجرة محفوظة ← null (الـ checkout بيرفض)", () => {
    expect(
      quoteCartShipping({ subtotalUsdCents: 100, config: { mode: "flat", defaultDesi: 1 } })
        .feeUsdCents,
    ).toBeNull();
  });
});
