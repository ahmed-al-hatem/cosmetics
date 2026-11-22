import type { Locale } from "next-intl";
import { getTranslations } from "next-intl/server";
import { JsonLd } from "@/components/seo/json-ld";
import { absoluteUrl } from "@/i18n/absolute-url";
import { contentPageHref } from "../pages";
import type { ContentPageData } from "../server/page-data";
import { MarkdownBody } from "./markdown-body";

/** صفحة محتوى (قانونية أو صفحة المالك) — Server component: العنوان، مسار التصفح (JSON-LD)، والنص */
export async function ContentPage({ locale, page }: { locale: Locale; page: ContentPageData }) {
  const t = await getTranslations("catalog.breadcrumb");

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-3 pt-4 pb-8 md:px-4 lg:px-6">
      <JsonLd
        data={{
          "@type": "BreadcrumbList",
          itemListElement: [
            { name: t("home"), item: absoluteUrl(locale, "/") },
            { name: page.title, item: absoluteUrl(locale, contentPageHref(page)) },
          ].map((crumb, i) => ({ "@type": "ListItem", position: i + 1, ...crumb })),
        }}
      />
      <h1 className="text-title leading-snug font-bold">{page.title}</h1>
      <MarkdownBody markdown={page.body} />
    </main>
  );
}
