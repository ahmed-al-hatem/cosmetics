import { describe, expect, it } from "vitest";
import { calcShippingUsdCents, calcTotalDesi, ShippingError, type ShippingRate } from "./shipping";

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
