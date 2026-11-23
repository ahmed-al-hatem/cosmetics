import { describe, expect, it } from "vitest";
import { changesAvailability } from "./status";

describe("changesAvailability", () => {
  it("الإلغاء والإرجاع للرف بيغيّروا المتاح", () => {
    expect(changesAvailability("cancelled")).toBe(true);
    expect(changesAvailability("returned")).toBe(true);
    expect(changesAvailability("returned", { restock: true })).toBe(true);
  });

  it("إرجاع تالف، شحن، تأكيد، تسليم ← المتاح ما بيتغيّر", () => {
    expect(changesAvailability("returned", { restock: false })).toBe(false);
    expect(changesAvailability("shipped")).toBe(false);
    expect(changesAvailability("new")).toBe(false);
    expect(changesAvailability("processing")).toBe(false);
    expect(changesAvailability("delivered")).toBe(false);
  });
});
