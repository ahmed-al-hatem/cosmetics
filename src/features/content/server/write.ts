import "server-only";
import { and, eq, ne } from "drizzle-orm";
import { db, type Executor } from "@/db";
import { contentPages } from "@/db/schema";
import { defaultLocale } from "@/config/site";
import { ContentError } from "../errors";
import { contentPagePath, isConsentDoc } from "../pages";
import type { PageInput } from "../schemas";

/**
 * كتابة صفحات المحتوى (اللوحة). كل دالة بترجع شو لازم يتجدّد بالمتجر:
 * - `none`: ما تغيّر شي ظاهر (مسودة).
 * - `page`: نص صفحة منشورة بس ← `revalidateLocalePath(path)`.
 * - `all`: الفوتر أو الـ sitemap أو رابط تغيّر (نشر أول، إيقاف، عنوان، slug، حذف) ← كل الصفحات.
 */
export type StorefrontEffect =
  { kind: "none" } | { kind: "page"; path: `/${string}` } | { kind: "all" };

const NONE: StorefrontEffect = { kind: "none" };
const ALL: StorefrontEffect = { kind: "all" };

const isUniqueViolation = (e: unknown): boolean => {
  const err = e as { code?: string; cause?: { code?: string } } | null;
  return err?.code === "23505" || err?.cause?.code === "23505";
};

async function lockPage(tx: Executor, id: number) {
  const [row] = await tx
    .select()
    .from(contentPages)
    .where(and(eq(contentPages.id, id), eq(contentPages.locale, defaultLocale)))
    .for("update");
  if (!row) throw new ContentError("PAGE_NOT_FOUND");
  return row;
}

async function assertSlugFree(tx: Executor, slug: string, exceptId?: number) {
  const [taken] = await tx
    .select({ id: contentPages.id })
    .from(contentPages)
    .where(
      and(
        eq(contentPages.locale, defaultLocale),
        eq(contentPages.slug, slug),
        exceptId === undefined ? undefined : ne(contentPages.id, exceptId),
      ),
    )
    .limit(1);
  if (taken) throw new ContentError("PAGE_SLUG_TAKEN");
}

/**
 * «حفظ كمسودة» / «نشر».
 * - صفحة `draft` (ما انشرت أبداً): المسودة بتنكتب بـ `title`/`body` مباشرة.
 * - صفحة منشورة أو موقوفة: المسودة بـ `draftTitle`/`draftBody` — الموقع ما بيتغيّر لحد «نشر».
 * - «نشر»: النص بيصير المنشور، المسودة بتنمسح، والحالة `published`.
 * - صفحة النظام: الـ slug ثابت (أي قيمة من الفورم بتنتجاهل). الـ slug لغير النظام بيتطبّق فوراً.
 */
export async function savePage(
  input: PageInput,
  adminId: string,
): Promise<{ id: number; effect: StorefrontEffect }> {
  const publish = input.intent === "publish";
  const now = new Date();
  try {
    return await db.transaction(async (tx) => {
      if (input.id === undefined) {
        await assertSlugFree(tx, input.slug);
        const [row] = await tx
          .insert(contentPages)
          .values({
            slug: input.slug,
            locale: defaultLocale,
            title: input.title,
            body: input.body,
            status: publish ? "published" : "draft",
            publishedAt: publish ? now : null,
            updatedBy: adminId,
          })
          .returning({ id: contentPages.id });
        return { id: row.id, effect: publish ? ALL : NONE };
      }

      const row = await lockPage(tx, input.id);
      const slug = row.isLegal ? row.slug : input.slug;
      const slugChanged = slug !== row.slug;
      if (slugChanged) await assertSlugFree(tx, slug, row.id);

      if (publish) {
        await tx
          .update(contentPages)
          .set({
            slug,
            title: input.title,
            body: input.body,
            draftTitle: null,
            draftBody: null,
            status: "published",
            publishedAt: now,
            updatedBy: adminId,
          })
          .where(eq(contentPages.id, row.id));
        const footerChanged =
          row.status !== "published" || slugChanged || input.title !== row.title;
        return {
          id: row.id,
          effect: footerChanged ? ALL : { kind: "page", path: contentPagePath({ ...row, slug }) },
        };
      }

      if (row.status === "draft") {
        await tx
          .update(contentPages)
          .set({
            slug,
            title: input.title,
            body: input.body,
            draftTitle: null,
            draftBody: null,
            updatedBy: adminId,
          })
          .where(eq(contentPages.id, row.id));
        return { id: row.id, effect: NONE };
      }

      // منشورة أو موقوفة: مسودة جنب المنشور (مطابقة للمنشور ← ما في مسودة)
      const same = input.title === row.title && input.body === row.body;
      await tx
        .update(contentPages)
        .set({
          slug,
          draftTitle: same ? null : input.title,
          draftBody: same ? null : input.body,
          updatedBy: adminId,
        })
        .where(eq(contentPages.id, row.id));
      return { id: row.id, effect: slugChanged && row.status === "published" ? ALL : NONE };
    });
  } catch (e) {
    if (isUniqueViolation(e)) throw new ContentError("PAGE_SLUG_TAKEN");
    throw e;
  }
}

/**
 * «إيقاف» (منشورة ← موقوفة: 404 وبتطلع من الفوتر والـ sitemap) أو «نشر» النسخة المحفوظة كما
 * هي (موقوفة أو مسودة ← منشورة). صفحات موافقة الـ checkout ما بتتوقف.
 */
export async function setPageStatus(
  id: number,
  status: "published" | "disabled",
  adminId: string,
): Promise<StorefrontEffect> {
  return db.transaction(async (tx) => {
    const row = await lockPage(tx, id);
    if (row.status === status) return NONE;

    if (status === "disabled") {
      if (row.isLegal && isConsentDoc(row.slug)) throw new ContentError("PAGE_CONSENT_REQUIRED");
      if (row.status !== "published") return NONE;
      await tx
        .update(contentPages)
        .set({ status: "disabled", updatedBy: adminId })
        .where(eq(contentPages.id, row.id));
      return ALL;
    }

    if (row.title.trim() === "" || row.body.trim() === "") throw new ContentError("PAGE_EMPTY");
    await tx
      .update(contentPages)
      .set({ status: "published", publishedAt: new Date(), updatedBy: adminId })
      .where(eq(contentPages.id, row.id));
    return ALL;
  });
}

/** يمسح المسودة — النسخة المنشورة بتضل */
export async function discardDraft(id: number, adminId: string): Promise<void> {
  await db.transaction(async (tx) => {
    await lockPage(tx, id);
    await tx
      .update(contentPages)
      .set({ draftTitle: null, draftBody: null, updatedBy: adminId })
      .where(eq(contentPages.id, id));
  });
}

/** حذف نهائي — صفحات المالك بس (صفحات النظام: `PAGE_SYSTEM`) */
export async function deletePage(id: number): Promise<StorefrontEffect> {
  return db.transaction(async (tx) => {
    const row = await lockPage(tx, id);
    if (row.isLegal) throw new ContentError("PAGE_SYSTEM");
    await tx.delete(contentPages).where(eq(contentPages.id, row.id));
    return row.status === "published" ? ALL : NONE;
  });
}
