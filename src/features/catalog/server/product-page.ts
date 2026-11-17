import "server-only";
import type { Metadata } from "next";
import type { Locale } from "next-intl";
import { getTranslations } from "next-intl/server";
import { getPurchaseInfo, getStoreProfile } from "@/features/settings/server/settings";
import { absoluteUrl, type AppHref } from "@/i18n/absolute-url";
import { truncate } from "@/utils/truncate";
import type { ProductDetail } from "../product";
import { getProduct, listRelatedProducts } from "./queries";

/**
 * بيانات وميتاداتا صفحة المنتج (`/منتجات/<slug>`). الصفحة بـ app/ بتستدعي هون بس.
 * null ← `notFound()` (مش موجود، مؤرشف/مسودة، تصنيفه معطّل، أو بدون متغير فعّال).
 */
export async function loadProductPage(locale: Locale, slug: string) {
  const product = await getProduct(locale, slug);
  if (!product) return null;
  const [related, purchase] = await Promise.all([
    listRelatedProducts(locale, product),
    getPurchaseInfo(),
  ]);
  return { product, related, purchase };
}

export function productHref(product: Pick<ProductDetail, "slug">): AppHref {
  return { pathname: "/products/[slug]", params: { slug: product.slug } };
}

/** نص للوصف: بدون وسوم HTML وفراغات مكررة */
function plain(text: string): string {
  return text
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** seo-page §2: عنوان ≤ 60، وصف ≤ 155، canonical بدون query، صورة OG الرئيسية */
export async function productMetadata(locale: Locale, product: ProductDetail): Promise<Metadata> {
  const [t, tSite, profile] = await Promise.all([
    getTranslations("catalog.product"),
    getTranslations("site"),
    getStoreProfile(),
  ]);
  const store = profile.name[locale] || profile.name.ar || tSite("name");
  const title = product.metaTitle ?? truncate(t("metaTitle", { name: product.name, store }), 60);
  const description = truncate(
    plain(
      product.metaDescription ??
        product.description ??
        t("metaDescription", { name: product.name, store }),
    ),
    155,
  );
  const url = absoluteUrl(locale, productHref(product));
  const image = product.images[0];

  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: {
      type: "website",
      title,
      description,
      url,
      siteName: store,
      locale,
      ...(image
        ? {
            images: [
              {
                url: image.url,
                alt: image.alt,
                ...(image.width && image.height
                  ? { width: image.width, height: image.height }
                  : {}),
              },
            ],
          }
        : {}),
    },
  };
}
