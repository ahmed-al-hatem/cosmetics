import type { AppPathname } from "@/i18n/routing";

/**
 * الصفحات القانونية (نقي — server و client). النص بـ `content/legal/<locale>/<slug>.md`
 * (`server/legal.ts`). عقد البيع عن بعد بيشمل نموذج المعلومات المسبقة (موافقة الـ checkout).
 */

export const LEGAL_DOCS = ["kvkk", "distance-sales", "returns", "privacy"] as const;
export type LegalDoc = (typeof LEGAL_DOCS)[number];

/** المسار الداخلي لكل صفحة (الظاهر مترجم بـ `routing.ts`) */
export const LEGAL_PATHNAMES = {
  kvkk: "/kvkk",
  "distance-sales": "/distance-sales",
  returns: "/returns",
  privacy: "/privacy",
} as const satisfies Record<LegalDoc, AppPathname>;

export function isLegalDoc(slug: string): slug is LegalDoc {
  return (LEGAL_DOCS as readonly string[]).includes(slug);
}

export type ParsedLegalDoc = {
  /** نص أول `# ` — عنوان الصفحة (h1) والـ title */
  title: string;
  /** أول فقرة كنص عادي — الـ meta description (فاضي إذا ما في) */
  summary: string;
  /** الـ Markdown بدون العنوان والتعليقات */
  body: string;
};

/**
 * يفصل العنوان عن النص. العنوان من الملف نفسه، فلما المالك يبدّل النص بيتبدّل الـ title معه.
 * تعليقات HTML (`<!-- placeholder -->`) بتنشال — ما بتوصل للصفحة.
 */
export function parseLegalDoc(markdown: string): ParsedLegalDoc {
  const lines = markdown
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/\r\n?/g, "\n")
    .split("\n");
  const titleIndex = lines.findIndex((line) => /^#\s+\S/.test(line));
  const title = titleIndex === -1 ? "" : lines[titleIndex].replace(/^#\s+/, "").trim();
  if (titleIndex !== -1) lines.splice(titleIndex, 1);
  const body = lines.join("\n").trim();

  const firstParagraph =
    body
      .split(/\n\s*\n/)
      .map((block) => block.trim())
      .find((block) => block && !/^(#|[-*+]\s|\d+[.)]\s|>|\||```)/.test(block)) ?? "";
  const summary = firstParagraph
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[*_`~]/g, "")
    .replace(/\s+/g, " ")
    .trim();

  return { title, summary, body };
}
