import "server-only";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { unstable_cache } from "next/cache";
import { db } from "@/db";
import { contentPages, users } from "@/db/schema";
import { tags } from "@/config/cache-tags";
import { defaultLocale, type Locale } from "@/config/site";
import type { PageStatus } from "../pages";

/**
 * قراءة صفحات المحتوى. المتجر: المنشورة بس، مكاشة بـ `tags.contentPages` (الصفحات ● بتورث
 * الـ tag)؛ اللغة بدون ترجمة ← العربي. اللوحة: كل شي، بدون كاش.
 */

type DbLocale = (typeof contentPages.$inferSelect)["locale"];

/** اللغة المطلوبة + العربي (fallback) */
const localesFor = (locale: Locale): DbLocale[] => [...new Set<DbLocale>([locale, defaultLocale])];

export type PublishedPage = {
  slug: string;
  isLegal: boolean;
  title: string;
  body: string;
  /** ISO — unstable_cache بيخزّن JSON */
  updatedAt: string;
};

export type PublishedPageLink = Omit<PublishedPage, "body">;

/** صفحة منشورة بالـ slug (null = مش موجودة أو مسودة أو موقوفة ← 404) */
export const getPublishedPage = unstable_cache(
  async (slug: string, locale: Locale): Promise<PublishedPage | null> => {
    const rows = await db
      .select({
        slug: contentPages.slug,
        locale: contentPages.locale,
        isLegal: contentPages.isLegal,
        title: contentPages.title,
        body: contentPages.body,
        updatedAt: contentPages.updatedAt,
      })
      .from(contentPages)
      .where(
        and(
          eq(contentPages.slug, slug),
          eq(contentPages.status, "published"),
          inArray(contentPages.locale, localesFor(locale)),
        ),
      );
    const row = rows.find((r) => r.locale === locale) ?? rows[0];
    if (!row) return null;
    return {
      slug: row.slug,
      isLegal: row.isLegal,
      title: row.title,
      body: row.body,
      updatedAt: row.updatedAt.toISOString(),
    };
  },
  ["content-page"],
  { tags: [tags.contentPages] },
);

/** كل الصفحات المنشورة (الفوتر والـ sitemap) — صفحات النظام أولاً، بعدين الأقدم */
export const listPublishedPages = unstable_cache(
  async (locale: Locale): Promise<PublishedPageLink[]> => {
    const rows = await db
      .select({
        slug: contentPages.slug,
        locale: contentPages.locale,
        isLegal: contentPages.isLegal,
        title: contentPages.title,
        updatedAt: contentPages.updatedAt,
      })
      .from(contentPages)
      .where(
        and(eq(contentPages.status, "published"), inArray(contentPages.locale, localesFor(locale))),
      )
      .orderBy(desc(contentPages.isLegal), asc(contentPages.createdAt));
    // نسخة اللغة بتغطّي العربي بنفس الـ slug
    const bySlug = new Map<string, (typeof rows)[number]>();
    for (const r of rows) {
      if (!bySlug.has(r.slug) || r.locale === locale) bySlug.set(r.slug, r);
    }
    return [...bySlug.values()].map((r) => ({
      slug: r.slug,
      isLegal: r.isLegal,
      title: r.title,
      updatedAt: r.updatedAt.toISOString(),
    }));
  },
  ["content-page-links"],
  { tags: [tags.contentPages] },
);

/* ═════════════════════════ اللوحة ═════════════════════════ */

export type AdminPageRow = {
  id: number;
  slug: string;
  isLegal: boolean;
  status: PageStatus;
  /** العنوان الأحدث (المسودة إذا في) */
  title: string;
  hasDraft: boolean;
  updatedAt: Date;
  updatedByName: string | null;
};

export async function listAdminPages(): Promise<AdminPageRow[]> {
  const rows = await db
    .select({
      id: contentPages.id,
      slug: contentPages.slug,
      isLegal: contentPages.isLegal,
      status: contentPages.status,
      title: contentPages.title,
      draftTitle: contentPages.draftTitle,
      draftBody: contentPages.draftBody,
      updatedAt: contentPages.updatedAt,
      updatedByName: users.name,
    })
    .from(contentPages)
    .leftJoin(users, eq(users.id, contentPages.updatedBy))
    .where(eq(contentPages.locale, defaultLocale))
    .orderBy(desc(contentPages.isLegal), asc(contentPages.createdAt));
  return rows.map(({ draftTitle, draftBody, ...r }) => ({
    ...r,
    title: draftTitle ?? r.title,
    hasDraft: draftTitle !== null || draftBody !== null,
  }));
}

export type AdminPage = {
  id: number;
  slug: string;
  isLegal: boolean;
  status: PageStatus;
  /** النسخة المنشورة (أو نص المسودة لصفحة `draft`) */
  title: string;
  body: string;
  draftTitle: string | null;
  draftBody: string | null;
  publishedAt: Date | null;
  updatedAt: Date;
  updatedByName: string | null;
};

export async function loadAdminPage(id: number): Promise<AdminPage | null> {
  const [row] = await db
    .select({
      id: contentPages.id,
      slug: contentPages.slug,
      isLegal: contentPages.isLegal,
      status: contentPages.status,
      title: contentPages.title,
      body: contentPages.body,
      draftTitle: contentPages.draftTitle,
      draftBody: contentPages.draftBody,
      publishedAt: contentPages.publishedAt,
      updatedAt: contentPages.updatedAt,
      updatedByName: users.name,
    })
    .from(contentPages)
    .leftJoin(users, eq(users.id, contentPages.updatedBy))
    .where(and(eq(contentPages.id, id), eq(contentPages.locale, defaultLocale)));
  return row ?? null;
}
