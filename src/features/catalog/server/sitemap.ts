import "server-only";
import type { MetadataRoute } from "next";
import { routing } from "@/i18n/routing";
import { contentPageHref } from "@/features/content/pages";
import { listPublishedPages } from "@/features/content/server/pages";
import { absoluteUrl, type AppHref } from "@/i18n/absolute-url";
import { getCategoryTree, listSitemapBrands, listSitemapProducts } from "./queries";

/**
 * `sitemap.xml` (seo-page §7): الصفحات الثابتة، التصنيفات الفعّالة بالمستويين، والمنتجات
 * الظاهرة — لكل لغة مفعّلة، بروابط من `absoluteUrl` (`getPathname`).
 * صفحات المحتوى (القانونية وصفحات المالك): المنشورة بس — الموقوفة والمسودات برا.
 * الماركات: اللي إلها منتج ظاهر بس (الفاضية noindex). البحث (`/search`) noindex — مش هون.
 */
export async function buildSitemap(): Promise<MetadataRoute.Sitemap> {
  const entries: MetadataRoute.Sitemap = [];

  for (const locale of routing.locales) {
    const [tree, products, brands, pages] = await Promise.all([
      getCategoryTree(locale),
      listSitemapProducts(locale),
      listSitemapBrands(locale),
      listPublishedPages(locale),
    ]);
    const add = (href: AppHref, lastModified?: Date) =>
      entries.push({ url: absoluteUrl(locale, href), ...(lastModified && { lastModified }) });

    add("/");
    add("/products");
    for (const root of tree) {
      add({ pathname: "/[category]", params: { category: root.slug } });
      for (const child of root.children)
        add({
          pathname: "/[category]/[subcategory]",
          params: { category: root.slug, subcategory: child.slug },
        });
    }
    for (const p of products)
      add({ pathname: "/products/[slug]", params: { slug: p.slug } }, p.updatedAt);
    for (const b of brands)
      add({ pathname: "/brands/[slug]", params: { slug: b.slug } }, b.updatedAt);
    for (const page of pages) add(contentPageHref(page), new Date(page.updatedAt));
  }
  return entries;
}
