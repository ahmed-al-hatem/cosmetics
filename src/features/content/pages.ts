import type { AppPathname } from "@/i18n/routing";

/**
 * صفحات المحتوى (نقي — server و client). النص Markdown بجدول `content_pages` (جلسة 10.1).
 * - صفحات النظام (`isLegal`): النصوص القانونية الأربعة بروابط ثابتة مترجمة (`LEGAL_PATHNAMES`)،
 *   ما بتنحذف وما بيتغيّر الـ slug تبعها.
 * - صفحات المالك: `/صفحات/<slug>` (`/pages/[slug]` داخلياً) — بادئة خاصة، فما في تعارض مع
 *   slugs التصنيفات (و `صفحات` نفسها محجوزة للتصنيفات تلقائياً عبر `RESERVED_SLUGS`).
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

/**
 * صفحات موافقة الـ checkout (`<ConsentText>`): عقد البيع عن بعد (فيه نموذج المعلومات المسبقة)
 * و KVKK — ما بتنوقف ولا بتنحذف وإلا رابط الموافقة بيوصل لـ 404.
 */
export const CONSENT_DOCS = ["distance-sales", "kvkk"] as const satisfies readonly LegalDoc[];

export function isLegalDoc(slug: string): slug is LegalDoc {
  return (LEGAL_DOCS as readonly string[]).includes(slug);
}

export function isConsentDoc(slug: string): boolean {
  return (CONSENT_DOCS as readonly string[]).includes(slug);
}

export const PAGE_TITLE_MAX = 120;
export const PAGE_BODY_MAX = 60_000;
export const PAGE_SLUG_MAX = 80;

export const PAGE_STATUSES = ["draft", "published", "disabled"] as const;
export type PageStatus = (typeof PAGE_STATUSES)[number];

/** المسار الداخلي للصفحة — لـ `revalidateLocalePath` (أسماء المجلدات، الـ slug كما هو) */
export function contentPagePath(page: { slug: string; isLegal: boolean }): `/${string}` {
  return page.isLegal && isLegalDoc(page.slug) ? LEGAL_PATHNAMES[page.slug] : `/pages/${page.slug}`;
}

/** href داخلي للصفحة — لـ `Link` و `absoluteUrl` */
export function contentPageHref(page: { slug: string; isLegal: boolean }) {
  return page.isLegal && isLegalDoc(page.slug)
    ? LEGAL_PATHNAMES[page.slug]
    : ({ pathname: "/pages/[slug]", params: { slug: page.slug } } as const);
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
 * يفصل العنوان عن النص (ملفات `content/legal` والمسودات — الـ seed)، ومنه ملخص الصفحة
 * (`summary` = الـ meta description). تعليقات HTML (`<!-- placeholder -->`) بتنشال.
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

/**
 * عنوان الملف + النص بدون سطر العنوان، **مع** التعليقات (علامة `<!-- placeholder` بتضل بالنص
 * حتى `launch:ready` يعرف إنه مؤقت؛ الصفحة ما بتعرض HTML خام). للـ seed.
 */
export function splitMarkdownTitle(markdown: string): { title: string; body: string } {
  const text = markdown.replace(/\r\n?/g, "\n");
  const { title } = parseLegalDoc(text);
  if (!title) return { title, body: text.trim() };
  const body = text
    .replace(/^#\s+\S.*$\n?/m, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return { title, body };
}

/** خانات لسا ما تعبّت بالمسودة (`[[ ]]`) */
export function hasUnfilledFields(markdown: string): boolean {
  return /\[\[[^\]]*\]\]/.test(markdown);
}

export const PLACEHOLDER_MARK = "<!-- placeholder";

export function isPlaceholderText(markdown: string): boolean {
  return markdown.includes(PLACEHOLDER_MARK);
}
