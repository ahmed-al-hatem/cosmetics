import { describe, expect, it } from "vitest";
import { routing } from "@/i18n/routing";
import { LEGAL_DOCS, LEGAL_PATHNAMES, parseLegalDoc } from "./legal";

describe("parseLegalDoc", () => {
  it("العنوان من أول # والتعليقات بتنشال", () => {
    const doc = parseLegalDoc(
      "<!-- placeholder -->\r\n\r\n# سياسة الخصوصية\r\n\r\nنص **أول** [فقرة](https://x.test).\r\n\r\n## قسم\r\n\r\nتاني",
    );
    expect(doc.title).toBe("سياسة الخصوصية");
    expect(doc.summary).toBe("نص أول فقرة.");
    expect(doc.body).not.toContain("placeholder");
    expect(doc.body).not.toMatch(/^# /m);
    expect(doc.body).toContain("## قسم");
  });

  it("الملخص بيتخطّى العناوين والقوائم", () => {
    expect(parseLegalDoc("# ع\n\n## قسم\n\n- بند\n\nالفقرة").summary).toBe("الفقرة");
  });

  it("بدون عنوان ← title فاضي (الصفحة بتاخد اسمها من الترجمة)", () => {
    expect(parseLegalDoc("نص بس").title).toBe("");
  });
});

describe("LEGAL_PATHNAMES", () => {
  it.each(LEGAL_DOCS)("%s إله مسار مترجم بـ routing.ts", (doc) => {
    expect(routing.pathnames).toHaveProperty(LEGAL_PATHNAMES[doc]);
  });
});
