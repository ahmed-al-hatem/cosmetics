import { describe, expect, it } from "vitest";
import { addressLines } from "./address";

const base = {
  neighborhood: "Akşemsettin Mah.",
  street: "Fevzipaşa Cad.",
  buildingNo: "45",
  apartmentNo: null,
  districtName: "Fatih",
  provinceLabel: "إسطنبول — İstanbul",
};

describe("addressLines", () => {
  it("بدون شقة", () => {
    expect(addressLines(base)).toEqual([
      "Akşemsettin Mah., Fevzipaşa Cad. No: 45",
      "Fatih — إسطنبول — İstanbul",
    ]);
  });

  it("مع رقم الشقة", () => {
    expect(addressLines({ ...base, apartmentNo: "3" })[0]).toBe(
      "Akşemsettin Mah., Fevzipaşa Cad. No: 45/3",
    );
  });
});
