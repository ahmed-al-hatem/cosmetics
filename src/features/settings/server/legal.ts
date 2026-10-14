import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { defaultLocale, type Locale } from "@/config/site";

/**
 * نصوص الصفحات القانونية: content/legal/<locale>/<slug>.md (بالـ repo، مش بالـ DB).
 * الصفحات بتتولّد static وقت الـ build، فتعديل النص = deploy جديد.
 * next.config.ts بيضمّن content/legal بالـ server trace (outputFileTracingIncludes)
 * حتى إعادة توليد الصفحة (ISR) تلاقي الملفات على Vercel أو VPS.
 */

export const LEGAL_DOCS = ["kvkk", "distance-sales", "returns", "privacy"] as const;
export type LegalDoc = (typeof LEGAL_DOCS)[number];

const LEGAL_DIR = path.join(process.cwd(), "content", "legal");

export function isLegalDoc(slug: string): slug is LegalDoc {
  return (LEGAL_DOCS as readonly string[]).includes(slug);
}

/** Markdown خام. إذا اللغة ما إلها ترجمة بيرجع العربي. الـ slug من القائمة بس (ما في path traversal) */
export async function getLegalDoc(slug: LegalDoc, locale: Locale): Promise<string> {
  if (!isLegalDoc(slug)) throw new Error(`Unknown legal doc: ${String(slug)}`);
  try {
    return await readFile(path.join(LEGAL_DIR, locale, `${slug}.md`), "utf8");
  } catch (e) {
    if (locale === defaultLocale || (e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
    return readFile(path.join(LEGAL_DIR, defaultLocale, `${slug}.md`), "utf8");
  }
}
