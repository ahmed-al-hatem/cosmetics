import { describe, expect, it } from "vitest";
import { getLegalDoc, isLegalDoc, LEGAL_DOCS } from "./legal";

describe("getLegalDoc", () => {
  it.each(LEGAL_DOCS)("ar/%s موجود وفيه عنوان", async (slug) => {
    expect(await getLegalDoc(slug, "ar")).toMatch(/^# .+/m);
  });

  it("لغة بدون ترجمة ← العربي", async () => {
    expect(await getLegalDoc("kvkk", "tr")).toBe(await getLegalDoc("kvkk", "ar"));
  });

  it("slug برا القائمة مرفوض (ما في path traversal)", async () => {
    expect(isLegalDoc("../../package")).toBe(false);
    await expect(getLegalDoc("../../package" as never, "ar")).rejects.toThrow(/Unknown/);
  });
});
