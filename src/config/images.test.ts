import { describe, expect, it } from "vitest";
import { r2RemotePatterns } from "./images";

describe("r2RemotePatterns", () => {
  it("بدون رابط (الـ CI) ← فاضي", () => {
    expect(r2RemotePatterns(undefined)).toEqual([]);
  });

  it("رابط الـ bucket ← pattern لكل المسارات تحته", () => {
    const [p] = r2RemotePatterns("https://cdn.example.com");
    expect(p?.protocol).toBe("https:");
    expect(p?.hostname).toBe("cdn.example.com");
    expect(p?.pathname).toBe("/**");
  });

  it("بيحافظ على مسار فرعي", () => {
    expect(r2RemotePatterns("https://pub.r2.dev/store")[0]?.pathname).toBe("/store/**");
  });
});
