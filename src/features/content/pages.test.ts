import { describe, expect, it } from "vitest";
import { routing } from "@/i18n/routing";
import {
  contentPagePath,
  hasUnfilledFields,
  isConsentDoc,
  isPlaceholderText,
  LEGAL_DOCS,
  LEGAL_PATHNAMES,
  parseLegalDoc,
  splitMarkdownTitle,
} from "./pages";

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

describe("splitMarkdownTitle", () => {
  it("بيشيل سطر العنوان بس والتعليقات بتضل", () => {
    const { title, body } = splitMarkdownTitle(
      ["<!-- placeholder -->", "", "# KVKK", "", "نص"].join("\r\n"),
    );
    expect(title).toBe("KVKK");
    expect(body).toBe(["<!-- placeholder -->", "", "نص"].join("\n"));
    expect(isPlaceholderText(body)).toBe(true);
  });

  it("بدون عنوان ← النص كله", () => {
    expect(splitMarkdownTitle("نص بس")).toEqual({ title: "", body: "نص بس" });
  });
});

describe("pages", () => {
  it("مسار صفحة النظام ثابت، وصفحة المالك تحت /pages", () => {
    expect(contentPagePath({ slug: "kvkk", isLegal: true })).toBe("/kvkk");
    expect(contentPagePath({ slug: "من-نحن", isLegal: false })).toBe("/pages/من-نحن");
    // slug قانوني بس مش صفحة نظام ← تحت /pages
    expect(contentPagePath({ slug: "kvkk", isLegal: false })).toBe("/pages/kvkk");
  });

  it("صفحات الموافقة", () => {
    expect(isConsentDoc("kvkk")).toBe(true);
    expect(isConsentDoc("distance-sales")).toBe(true);
    expect(isConsentDoc("privacy")).toBe(false);
  });

  it("خانات [[ ]] الفاضية", () => {
    expect(hasUnfilledFields("الاسم: [[الاسم التجاري]]")).toBe(true);
    expect(hasUnfilledFields("الاسم: [[ ]]")).toBe(true);
    expect(hasUnfilledFields("رابط [نص](https://x.test)")).toBe(false);
  });
});
