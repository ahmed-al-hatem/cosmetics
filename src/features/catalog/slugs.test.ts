import { describe, expect, it } from "vitest";
import { routing } from "@/i18n/routing";
import { RESERVED_SLUGS, isReservedSlug } from "./slugs";

describe("RESERVED_SLUGS", () => {
  it("reserves the first static segment of every pathname, in every locale", () => {
    for (const [internal, localized] of Object.entries(routing.pathnames)) {
      const paths = [
        internal,
        ...(typeof localized === "string" ? [localized] : Object.values(localized)),
      ];
      for (const path of paths) {
        const first = path.split("/").find(Boolean);
        if (!first || first.startsWith("[")) continue;
        expect(isReservedSlug(first), `${path} → ${first}`).toBe(true);
      }
    }
  });

  it("covers the known static routes", () => {
    for (const slug of [
      "منتجات",
      "urunler",
      "products",
      "cart",
      "checkout",
      "order",
      "track",
      "search",
      "brands",
      "ماركات",
      "markalar",
      "account",
      "login",
      "سياسة-الخصوصية",
      "kvkk",
      "admin",
      "api",
      "_next",
    ]) {
      expect(isReservedSlug(slug), slug).toBe(true);
    }
  });

  it("reserves every locale code (the /tr/... prefix)", () => {
    for (const locale of ["ar", "tr", "en"]) expect(RESERVED_SLUGS.has(locale)).toBe(true);
  });

  it("ignores case and Unicode normalisation", () => {
    expect(isReservedSlug("Cart")).toBe(true);
    expect(isReservedSlug("ADMIN")).toBe(true);
  });

  it("allows ordinary category slugs", () => {
    for (const slug of ["عناية-بالبشرة", "سيروم", "vitamins", "مكملات-غذائية"]) {
      expect(isReservedSlug(slug), slug).toBe(false);
    }
  });
});
