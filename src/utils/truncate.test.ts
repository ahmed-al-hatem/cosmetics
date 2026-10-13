import { describe, expect, it } from "vitest";
import { truncate } from "./truncate";

describe("truncate", () => {
  it("النص القصير بيرجع متل ما هو", () => {
    expect(truncate("كريم", 10)).toBe("كريم");
    expect(truncate("كريم", 4)).toBe("كريم");
  });

  it("الطول النهائي مع الـ suffix ما بيتجاوز max", () => {
    const out = truncate("كريم مرطب للبشرة الجافة", 10);
    expect(Array.from(out)).toHaveLength(10);
    expect(out.endsWith("…")).toBe(true);
  });

  it("بيشيل الفراغ قبل الـ suffix", () => {
    expect(truncate("كريم مرطب", 6)).toBe("كريم…");
  });

  it("ما بيقسم emoji", () => {
    expect(truncate("🌿🌿🌿🌿", 3)).toBe("🌿🌿…");
  });

  it("suffix مخصص", () => {
    expect(truncate("abcdefgh", 6, "...")).toBe("abc...");
  });
});
