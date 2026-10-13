import { describe, expect, it } from "vitest";
import { normalizeArabic, slugifyArabic } from "./arabic";

describe("normalizeArabic", () => {
  it("بيوحّد الهمزات والتاء المربوطة والألف المقصورة", () => {
    expect(normalizeArabic("أإآا")).toBe("اااا");
    expect(normalizeArabic("بشرة")).toBe("بشره");
    expect(normalizeArabic("مستشفى")).toBe("مستشفي");
  });

  it("بيشيل التشكيل والتطويل", () => {
    expect(normalizeArabic("مُرَطِّـــبٌ لِلْبَشَرَة")).toBe(normalizeArabic("مرطب للبشره"));
    expect(normalizeArabic("مُرَطِّـــبٌ")).toBe("مرطب");
  });

  it("أرقام لاتينية ومسافات موحّدة و lowercase", () => {
    expect(normalizeArabic("  سيروم  ٥٠ مل  ")).toBe("سيروم 50 مل");
    expect(normalizeArabic("Vitamin C")).toBe("vitamin c");
  });
});

describe("slugifyArabic", () => {
  it("مسافات ← شرطات، والحروف بتضل متل ما هي", () => {
    expect(slugifyArabic("عناية بالبشرة")).toBe("عناية-بالبشرة");
  });

  it("بيشيل التشكيل والتطويل والرموز ويدمج الشرطات", () => {
    expect(slugifyArabic("  سِيـرُوم — فيتامين (C) ١٠٪!  ")).toBe("سيروم-فيتامين-c-10");
  });

  it("لاتيني مختلط", () => {
    expect(slugifyArabic("La Roche-Posay كريم")).toBe("la-roche-posay-كريم");
  });

  it("نص بدون حروف ← فاضي", () => {
    expect(slugifyArabic(" -- ")).toBe("");
  });
});
