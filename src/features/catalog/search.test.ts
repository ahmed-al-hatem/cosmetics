import { describe, expect, it } from "vitest";
import {
  SEARCH_MAX_TERMS,
  buildSearchText,
  escapeLike,
  normalizeSearch,
  parseSearchQuery,
} from "./search";

describe("buildSearchText", () => {
  it("normalizes the name and adds both brand names", () => {
    expect(
      buildSearchText({
        name: "مُرطِّب للبشرة",
        brand: { name: "La Roche-Posay", nameAr: "لاروش بوزيه" },
      }),
    ).toBe("مرطب للبشره la roche posay لاروش بوزيه");
  });

  it("works without a brand or an Arabic brand name", () => {
    expect(buildSearchText({ name: "سيروم فيتامين سي" })).toBe("سيروم فيتامين سي");
    expect(buildSearchText({ name: "كريم", brand: { name: "CeraVe", nameAr: null } })).toBe(
      "كريم cerave",
    );
  });
});

describe("parseSearchQuery", () => {
  it("matches the stored text whatever the spelling", () => {
    const stored = buildSearchText({ name: "مُرطِّب للبشرة" });
    const query = parseSearchQuery("  مرطب   للبشره ")!;
    expect(query.text).toBe("مرطب للبشره");
    for (const term of query.terms) expect(stored).toContain(term);
  });

  it("returns null for empty or symbol-only input", () => {
    expect(parseSearchQuery("")).toBeNull();
    expect(parseSearchQuery(null)).toBeNull();
    expect(parseSearchQuery(" - , ")).toBeNull();
  });

  it("dedupes and caps the terms", () => {
    const query = parseSearchQuery("a a b c d e f g h")!;
    expect(query.terms).toEqual(["a", "b", "c", "d", "e", "f"]);
    expect(query.terms).toHaveLength(SEARCH_MAX_TERMS);
  });

  it("drops symbols so LIKE wildcards never reach the query", () => {
    expect(parseSearchQuery("50% off_now")!.terms).toEqual(["50", "off", "now"]);
  });
});

describe("escapeLike", () => {
  it("escapes LIKE wildcards and the escape char", () => {
    expect(escapeLike("a%b_c\\d")).toBe("a\\%b\\_c\\\\d");
  });
});

describe("normalizeSearch", () => {
  it("unifies Arabic letter forms and Latin case", () => {
    expect(normalizeSearch("إيلّا  ACNÉ")).toBe("ايلا acné");
  });
});
