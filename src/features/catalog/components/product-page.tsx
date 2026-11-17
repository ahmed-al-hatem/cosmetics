import type { Locale } from "next-intl";
import { getTranslations } from "next-intl/server";
import { JsonLd } from "@/components/seo/json-ld";
import type { PurchaseInfo } from "@/features/settings/server/settings";
import { absoluteUrl, type AppHref } from "@/i18n/absolute-url";
import { Link } from "@/i18n/navigation";
import { waLink } from "@/utils/whatsapp";
import type { ListProduct } from "../listing";
import { productJsonLd, type ProductDetail } from "../product";
import { ProductCard } from "./product-card";
import { ProductNotes } from "./product-notes";
import { ProductSections } from "./product-sections";
import { ProductView } from "./product-view";

/**
 * صفحة المنتج — Server component: مسار التصفح، JSON-LD (`Product` + `BreadcrumbList`)، الجزء
 * التفاعلي (`ProductView`)، الأكورديون، و"منتجات مشابهة". كل النص والسعرين بالـ HTML (●).
 */
export async function ProductPage({
  locale,
  product,
  related,
  purchase,
}: {
  locale: Locale;
  product: ProductDetail;
  related: ListProduct[];
  purchase: PurchaseInfo;
}) {
  const t = await getTranslations("catalog");
  const href: AppHref = { pathname: "/products/[slug]", params: { slug: product.slug } };
  const url = absoluteUrl(locale, href);

  const parent = product.parentCategory;
  const categoryHref: AppHref = parent
    ? {
        pathname: "/[category]/[subcategory]",
        params: { category: parent.slug, subcategory: product.category.slug },
      }
    : { pathname: "/[category]", params: { category: product.category.slug } };
  const crumbs: { label: string; href: AppHref }[] = [{ label: t("breadcrumb.home"), href: "/" }];
  if (parent) {
    crumbs.push({
      label: parent.name,
      href: { pathname: "/[category]", params: { category: parent.slug } },
    });
  }
  crumbs.push({ label: product.category.name, href: categoryHref });

  const whatsappHref = purchase.whatsapp
    ? waLink(purchase.whatsapp, t("product.whatsappMessage", { name: product.name, url }))
    : null;

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-3.5 px-3 pt-3 pb-5 md:px-4 lg:gap-6 lg:px-6">
      <JsonLd data={productJsonLd(product, { url, imageUrls: product.images.map((i) => i.url) })} />
      <JsonLd
        data={{
          "@type": "BreadcrumbList",
          itemListElement: [...crumbs, { label: product.name, href }].map((crumb, i) => ({
            "@type": "ListItem",
            position: i + 1,
            name: crumb.label,
            item: absoluteUrl(locale, crumb.href),
          })),
        }}
      />

      <nav aria-label={t("breadcrumb.label")} className="text-caption text-muted-foreground">
        <ol className="flex flex-wrap items-center gap-x-1.5">
          {crumbs.map((crumb, i) => (
            <li key={i} className="flex items-center gap-1.5">
              <Link
                href={crumb.href}
                className="inline-flex min-h-11 items-center text-link underline underline-offset-4 hover:text-link-hover"
              >
                {crumb.label}
              </Link>
              {i < crumbs.length - 1 && <span aria-hidden="true">/</span>}
            </li>
          ))}
        </ol>
      </nav>

      <ProductView
        product={product}
        url={url}
        whatsappHref={whatsappHref}
        notes={<ProductNotes info={purchase} />}
      />

      <ProductSections product={product} />

      {related.length > 0 && (
        <section aria-labelledby="related-title" className="-mx-3 flex flex-col gap-3 md:mx-0">
          <div className="mx-3 flex items-baseline justify-between gap-2 md:mx-0">
            <h2 id="related-title" className="text-lg leading-snug font-bold">
              {t("product.related.title")}
            </h2>
            <Link
              href={categoryHref}
              className="inline-flex min-h-11 items-center text-sm text-link underline underline-offset-4 hover:text-link-hover"
            >
              {t("product.related.viewAll")}
            </Link>
          </div>
          {/* موبايل: شريط أفقي (148px للكرت)؛ من md شبكة */}
          <ul className="flex gap-3 overflow-x-auto px-3 md:grid md:grid-cols-4 md:overflow-visible md:px-0">
            {related.map((p) => (
              <li key={p.id} className="flex w-[148px] shrink-0 md:w-auto">
                <ProductCard product={p} action="outline" />
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
