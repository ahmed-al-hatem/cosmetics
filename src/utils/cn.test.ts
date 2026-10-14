import { describe, expect, it } from "vitest";
import { cn } from "./cn";

describe("cn", () => {
  it("بيشيل القيم الفاضية وبيحل تعارض Tailwind (الأخير بيربح)", () => {
    expect(cn("ps-2", false, undefined, "ps-4", { "font-bold": true, hidden: false })).toBe(
      "ps-4 font-bold",
    );
  });

  it("الـ logical properties ما بتتعارض مع بعض", () => {
    expect(cn("ps-2", "pe-4")).toBe("ps-2 pe-4");
  });
});
