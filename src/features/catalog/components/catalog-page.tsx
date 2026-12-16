import { StoreImage } from "@/components/store-image";
import type { Locale } from "next-intl";
import { getTranslations } from "next-intl/server";
import { JsonLd } from "@/components/seo/json-ld";
import { absoluteUrl, type AppHref } from "@/i18n/absolute-url";
import { Link } from "@/i18n/navigation";
import type { ListProduct } from "../listing";
import { ProductListing, type CategoryChip } from "./product-listing";

export type Crumb = { label: string; href: AppHref };

/** عدد المنتجات بـ `ItemList` (seo-page skill §4) */
const ITEM_LIST_SIZE = 20;

/**
 * صفحة قائمة (كل المنتجات أو تصنيف) — Server component: العنوان، مسار التصفح، JSON-LD،
 * والقائمة التفاعلية. `crumbs` بدون الرئيسية وبدون الصفحة الحالية.
 */
export async function CatalogPage({
  locale,
  title,
  href,
  crumbs,
  products,
  chips,
  showBrowseAll,
  logoUrl,
}: {
  locale: Locale;
  title: string;
  href: AppHref;
  crumbs: Crumb[];
  products: ListProduct[];
  chips: CategoryChip[];
  showBrowseAll: boolean;
  /** صفحة الماركة: الشعار جنب العنوان */
  logoUrl?: string | null;
}) {
  const t = await getTranslations("catalog.breadcrumb");
  const trail: Crumb[] = [{ label: t("home"), href: "/" }, ...crumbs, { label: title, href }];

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-3 px-3 pt-3 pb-6 md:px-4 lg:px-6">
      <JsonLd
        data={{
          "@type": "BreadcrumbList",
          itemListElement: trail.map((crumb, i) => ({
            "@type": "ListItem",
            position: i + 1,
            name: crumb.label,
            item: absoluteUrl(locale, crumb.href),
          })),
        }}
      />
      <JsonLd
        data={{
          "@type": "ItemList",
          name: title,
          numberOfItems: products.length,
          itemListElement: products.slice(0, ITEM_LIST_SIZE).map((p, i) => ({
            "@type": "ListItem",
            position: i + 1,
            name: p.name,
            url: absoluteUrl(locale, { pathname: "/products/[slug]", params: { slug: p.slug } }),
          })),
        }}
      />

      {crumbs.length > 0 && (
        <nav aria-label={t("label")} className="text-caption text-muted-foreground">
          <ol className="flex flex-wrap items-center gap-1.5">
            {trail.slice(0, -1).map((crumb, i) => (
              <li key={i} className="flex items-center gap-1.5">
                <Link
                  href={crumb.href}
                  className="text-link underline underline-offset-4 hover:text-link-hover"
                >
                  {crumb.label}
                </Link>
                <span aria-hidden="true">/</span>
              </li>
            ))}
            <li aria-current="page">{title}</li>
          </ol>
        </nav>
      )}

      <ProductListing
        products={products}
        chips={chips}
        showBrowseAll={showBrowseAll}
        heading={
          <div className="flex items-center gap-3">
            {logoUrl && (
              <span className="relative size-14 shrink-0 overflow-hidden rounded-xl border border-border bg-background md:size-16">
                {/* الشعار زينة جنب الاسم المكتوب — alt فاضي */}
                <StoreImage
                  src={logoUrl}
                  alt=""
                  fill
                  sizes="64px"
                  className="object-contain p-1.5"
                  priority
                />
              </span>
            )}
            <h1 className="text-title leading-snug font-bold">{title}</h1>
          </div>
        }
      />
    </main>
  );
}
