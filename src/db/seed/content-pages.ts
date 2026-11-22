import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Executor } from "@/db";
import { contentPages } from "@/db/schema";
import { LEGAL_DOCS, splitMarkdownTitle } from "@/features/content/pages";

/**
 * الصفحات القانونية الأربعة بجدول `content_pages` (جلسة 10.1) — بتنضاف إذا ناقصة بس، وما
 * بتكتب فوق تعديلات الأدمن (onConflictDoNothing على `locale + slug`).
 * - المنشور: `content/legal/ar/<slug>.md` (النص اللي كان بالموقع — `<!-- placeholder` بيضل
 *   بالنص حتى `launch:ready` يعرفه).
 * - المسودة: `docs/legal-drafts/ar/<slug>.md` إذا موجود (تعليقات HTML بتنشال) — المالك بيعبّي
 *   خانات `[[ ]]` باللوحة وبيضغط «نشر».
 */

const LIVE_DIR = path.join(process.cwd(), "content", "legal", "ar");
const DRAFT_DIR = path.join(process.cwd(), "docs", "legal-drafts", "ar");

async function readOptional(file: string): Promise<string | null> {
  try {
    return await readFile(file, "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw e;
  }
}

export async function seedContentPages(executor: Executor): Promise<number> {
  const rows = [];
  for (const slug of LEGAL_DOCS) {
    const live = splitMarkdownTitle(await readFile(path.join(LIVE_DIR, `${slug}.md`), "utf8"));
    const rawDraft = await readOptional(path.join(DRAFT_DIR, `${slug}.md`));
    const draft = rawDraft
      ? splitMarkdownTitle(rawDraft.replace(/<!--[\s\S]*?-->/g, "").trim())
      : null;
    rows.push({
      slug,
      locale: "ar" as const,
      isLegal: true,
      status: "published" as const,
      title: live.title || slug,
      body: live.body,
      draftTitle: draft ? draft.title || live.title || slug : null,
      draftBody: draft ? draft.body : null,
      publishedAt: new Date(),
    });
  }
  const inserted = await executor
    .insert(contentPages)
    .values(rows)
    .onConflictDoNothing()
    .returning({ id: contentPages.id });
  return inserted.length;
}
