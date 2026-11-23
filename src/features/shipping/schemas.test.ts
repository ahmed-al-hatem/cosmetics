import { describe, expect, it } from "vitest";
import { desiToTiers, shippingFormSchema, tiersToLimits, type ShippingFormInput } from "./schemas";

const form = (over: Partial<ShippingFormInput> = {}): ShippingFormInput => ({
  limits: [{ value: "2" }, { value: "5" }, { value: "10" }],
  zones: [
    { id: 1, name: "إسطنبول", prices: ["2", "3", "4.5", "7"], provinceIds: [34] },
    { name: "باقي تركيا", prices: ["3", "4.50", "6,5", "10"], provinceIds: [1, 6] },
  ],
  ...over,
});

describe("desiToTiers", () => {
  it("الحدود العليا ← شرائح متلاصقة بخانتين عشريتين، والأخيرة بلا حد", () => {
    expect(desiToTiers([200, 500, 1000])).toEqual([
      { desiMin: "0.00", desiMax: "2.00" },
      { desiMin: "2.01", desiMax: "5.00" },
      { desiMin: "5.01", desiMax: "10.00" },
      { desiMin: "10.01", desiMax: null },
    ]);
  });

  it("بدون حدود ← شريحة وحدة لكل الأوزان", () => {
    expect(desiToTiers([])).toEqual([{ desiMin: "0.00", desiMax: null }]);
  });

  it("tiersToLimits عكسها (قراءة الجدول من الداتابيز)", () => {
    expect(tiersToLimits(desiToTiers([200, 550, 1000]))).toEqual(["2", "5.5", "10"]);
  });
});

describe("shippingFormSchema", () => {
  it("فورم صحيح ← شرائح + أسعار بالسنت + المناطق بالترتيب", () => {
    const parsed = shippingFormSchema.parse(form());
    expect(parsed.tiers).toHaveLength(4);
    expect(parsed.zones[0]).toEqual({
      id: 1,
      name: "إسطنبول",
      prices: [200, 300, 450, 700],
      provinceIds: [34],
    });
    expect(parsed.zones[1]!.prices).toEqual([300, 450, 650, 1000]);
  });

  it("الحدود لازم تطلع (2، 2) ← خطأ على الحد التاني", () => {
    const r = shippingFormSchema.safeParse(form({ limits: [{ value: "2" }, { value: "2" }] }));
    expect(r.success).toBe(false);
    expect(r.error!.issues.map((i) => i.path.join("."))).toContain("limits.1.value");
  });

  it("حد مش رقم أو صفر ← خطأ", () => {
    for (const value of ["abc", "0", "1.234", ""]) {
      const r = shippingFormSchema.safeParse(form({ limits: [{ value }] }));
      expect(r.success, value).toBe(false);
    }
  });

  it("عدد الأسعار لازم = عدد الشرائح، وكل سعر إلزامي", () => {
    const short = form();
    short.zones[0]!.prices = ["2", "3"];
    expect(shippingFormSchema.safeParse(short).success).toBe(false);

    const empty = form();
    empty.zones[1]!.prices[2] = "";
    const r = shippingFormSchema.safeParse(empty);
    expect(r.error!.issues.map((i) => i.path.join("."))).toContain("zones.1.prices.2");
  });

  it("ولاية بمنطقتين ← خطأ؛ اسمين متشابهين ← خطأ", () => {
    const twice = form();
    twice.zones[1]!.provinceIds = [34, 6];
    expect(shippingFormSchema.safeParse(twice).success).toBe(false);

    const sameName = form();
    sameName.zones[1]!.name = " إسطنبول ";
    const r = shippingFormSchema.safeParse(sameName);
    expect(r.error!.issues.map((i) => i.path.join("."))).toContain("zones.1.name");
  });

  it("منطقة وحدة على الأقل", () => {
    expect(shippingFormSchema.safeParse(form({ zones: [] })).success).toBe(false);
  });
});
