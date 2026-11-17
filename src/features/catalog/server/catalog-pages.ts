import "server-only";
import type { Metadata } from "next";
import type { Locale } from "next-intl";
import { getTranslations } from "next-intl/server";
import { getStoreProfile } from "@/features/settings/server/settings";
import { absoluteUrl, type AppHref } from "@/i18n/absolute-url";
import { truncate } from "@/utils/truncate";
import type { CategoryChip } from "../components/product-listing";
import type { Crumb } from "../components/catalog-page";
import type { ListProduct } from "../listing";
import {
  findCategory,
  getCategoryTree,
  listAllProducts,
  listCategoryProducts,
  type CategoryNode,
} from "./queries";

/**
 * بيانات صفحات القائمة (`/منتجات`، `/<تصنيف>`، `/<تصنيف>/<فرعي>`): المنتجات، شرائح التصنيفات،
 * مسار التصفح، والـ metadata. الصفحات بـ app/ بتستدعي هون بس.
 *
 * الشرائح: كل المنتجات ← "الكل" + المستوى الأول؛ تصنيف إله أبناء ← "الكل" (هو) + أبناؤه؛
 * تصنيف بدون أبناء ← نفس شرائح كل المنتجات وهو النشط؛ فرعي ← "الكل" (أبوه) + إخوته.
 */

export type CatalogPageData = {
  title: string;
  href: AppHref;
  crumbs: Crumb[];
  products: ListProduct[];
  chips: CategoryChip[];
  showBrowseAll: boolean;
  /** للـ metadata */
  metaTitle: string | null;
  metaDescription: string | null;
  description: string | null;
};

const rootHref = (c: CategoryNode): AppHref => ({
  pathname: "/[category]",
  params: { category: c.slug },
});

const childHref = (parent: CategoryNode, c: CategoryNode): AppHref => ({
  pathname: "/[category]/[subcategory]",
  params: { category: parent.slug, subcategory: c.slug },
});

async function rootChips(locale: Locale, activeId: number | null): Promise<CategoryChip[]> {
  const [t, tree] = await Promise.all([getTranslations("catalog.chips"), getCategoryTree(locale)]);
  return [
    { key: "all", label: t("all"), href: "/products", active: activeId === null },
    ...tree.map((c) => ({
      key: String(c.id),
      label: c.name,
      href: rootHref(c),
      active: c.id === activeId,
    })),
  ];
}

async function childChips(parent: CategoryNode, activeId: number | null): Promise<CategoryChip[]> {
  const t = await getTranslations("catalog.chips");
  return [
    { key: "all", label: t("all"), href: rootHref(parent), active: activeId === null },
    ...parent.children.map((c) => ({
      key: String(c.id),
      label: c.name,
      href: childHref(parent, c),
      active: c.id === activeId,
    })),
  ];
}

export async function loadAllProductsPage(locale: Locale): Promise<CatalogPageData> {
  const t = await getTranslations("catalog.allProducts");
  const [products, chips] = await Promise.all([listAllProducts(locale), rootChips(locale, null)]);
  return {
    title: t("title"),
    href: "/products",
    crumbs: [],
    products,
    chips,
    showBrowseAll: false,
    metaTitle: null,
    metaDescription: t("metaDescription"),
    description: null,
  };
}

/** null ← التصنيف مش موجود أو غير فعّال (أو الفرعي مش تحت هالأب) ← `notFound()` */
export async function loadCategoryPage(
  locale: Locale,
  slug: string,
  childSlug?: string,
): Promise<CatalogPageData | null> {
  const found = await findCategory(locale, slug, childSlug);
  if (!found) return null;
  const { category, parent } = found;

  const [products, chips] = await Promise.all([
    listCategoryProducts(locale, category),
    parent
      ? childChips(parent, category.id)
      : category.children.length > 0
        ? childChips(category, null)
        : rootChips(locale, category.id),
  ]);

  return {
    title: category.name,
    href: parent ? childHref(parent, category) : rootHref(category),
    crumbs: parent ? [{ label: parent.name, href: rootHref(parent) }] : [],
    products,
    chips,
    showBrowseAll: true,
    metaTitle: category.metaTitle,
    metaDescription: category.metaDescription,
    description: category.description,
  };
}

/** seo-page §2: عنوان ≤ 60 ووصف ≤ 155، canonical بدون query (الفلاتر بالمتصفح بس) */
export async function catalogMetadata(locale: Locale, page: CatalogPageData): Promise<Metadata> {
  const [t, tSite, profile] = await Promise.all([
    getTranslations("catalog.category"),
    getTranslations("site"),
    getStoreProfile(),
  ]);
  const store = profile.name[locale] || profile.name.ar || tSite("name");
  const title = page.metaTitle ?? truncate(t("metaTitle", { name: page.title, store }), 60);
  const description = truncate(
    page.metaDescription ??
      (page.description?.trim() || t("metaDescription", { name: page.title, store })),
    155,
  );
  const url = absoluteUrl(locale, page.href);

  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { type: "website", title, description, url, siteName: store, locale },
  };
}
