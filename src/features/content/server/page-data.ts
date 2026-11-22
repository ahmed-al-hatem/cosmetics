import "server-only";
import type { Metadata } from "next";
import type { Locale } from "next-intl";
import { getTranslations } from "next-intl/server";
import { absoluteUrl } from "@/i18n/absolute-url";
import { getStoreProfile } from "@/features/settings/server/settings";
import { truncate } from "@/utils/truncate";
import { contentPageHref, parseLegalDoc, type LegalDoc } from "../pages";
import { getPublishedPage } from "./pages";

/** بيانات صفحة محتوى منشورة (قانونية أو صفحة المالك) والـ metadata تبعها */

export type ContentPageData = {
  slug: string;
  isLegal: boolean;
  title: string;
  /** أول فقرة — الـ meta description */
  summary: string;
  body: string;
};

/** صفحة منشورة، أو null (مش موجودة / مسودة / موقوفة ← `notFound()` بالـ route) */
export async function loadContentPage(
  slug: string,
  locale: Locale,
  kind: "legal" | "custom",
): Promise<ContentPageData | null> {
  const page = await getPublishedPage(slug, locale);
  // صفحة النظام على مسارها الثابت بس، وصفحة المالك تحت /صفحات بس
  if (!page || page.isLegal !== (kind === "legal")) return null;
  return {
    slug: page.slug,
    isLegal: page.isLegal,
    title: page.title,
    summary: parseLegalDoc(page.body).summary,
    body: page.body,
  };
}

export function loadLegalPage(slug: LegalDoc, locale: Locale) {
  return loadContentPage(slug, locale, "legal");
}

export async function contentPageMetadata(
  locale: Locale,
  page: ContentPageData,
): Promise<Metadata> {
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
  const url = absoluteUrl(locale, contentPageHref(page));

  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { type: "website", title, description, url, siteName: store, locale },
  };
}
