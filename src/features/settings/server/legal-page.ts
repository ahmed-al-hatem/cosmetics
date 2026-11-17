import "server-only";
import type { Metadata } from "next";
import type { Locale } from "next-intl";
import { getTranslations } from "next-intl/server";
import { absoluteUrl } from "@/i18n/absolute-url";
import { truncate } from "@/utils/truncate";
import { LEGAL_PATHNAMES, parseLegalDoc, type LegalDoc } from "../legal";
import { getLegalDoc } from "./legal";
import { getStoreProfile } from "./settings";

/** بيانات الصفحات القانونية الأربعة والـ metadata تبعها (النص من `getLegalDoc`) */

export type LegalPageData = { slug: LegalDoc; title: string; summary: string; body: string };

/** بيانات الصفحة. ملف بدون `# عنوان` ← اسم الصفحة من الترجمة (نفس رابط الفوتر) */
export async function loadLegalPage(slug: LegalDoc, locale: Locale): Promise<LegalPageData> {
  const [raw, t] = await Promise.all([getLegalDoc(slug, locale), getTranslations("legal")]);
  const doc = parseLegalDoc(raw);
  return { slug, ...doc, title: doc.title || t(`titles.${slug}`) };
}

export async function legalMetadata(locale: Locale, page: LegalPageData): Promise<Metadata> {
  const [t, tSite, profile] = await Promise.all([
    getTranslations("legal"),
    getTranslations("site"),
    getStoreProfile(),
  ]);
  const store = profile.name[locale] || profile.name.ar || tSite("name");
  const title = truncate(t("metaTitle", { title: page.title, store }), 60);
  const description = truncate(
    page.summary || t("metaDescription", { title: page.title, store }),
    155,
  );
  const url = absoluteUrl(locale, LEGAL_PATHNAMES[page.slug]);

  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { type: "website", title, description, url, siteName: store, locale },
  };
}
