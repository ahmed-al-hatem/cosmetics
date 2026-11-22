import "server-only";
import type { Metadata } from "next";
import type { Locale } from "next-intl";
import { getTranslations } from "next-intl/server";
import type { HomeBanner } from "@/db/schema";
import {
  getHomeBannerSetting,
  getPurchaseInfo,
  getStoreProfile,
} from "@/features/settings/server/settings";
import { absoluteUrl, type AppHref } from "@/i18n/absolute-url";
import { publicUrl } from "@/lib/storage";
import { truncate } from "@/utils/truncate";
import { bannerView, storeJsonLd } from "../home";
import {
  findListedProduct,
  getCategoryTree,
  listAllProducts,
  listFeaturedProducts,
} from "./queries";

/** «وصل حديثاً» بالرئيسية: أحدث المتوفر، بدون اللي ظاهر بالمميزة */
export const NEW_ARRIVALS_LIMIT = 8;

/**
 * بيانات الرئيسية (●، ISR): البانر (`settings.home_banner`)، التصنيفات، المنتجات المميزة،
 * شريط الثقة (طرق الدفع وحد الشحن من الإعدادات)، و JSON-LD المتجر. كلها مكاشة بـ tags
 * (`settings`، `catalog`، `exchange-rate`)، فالرئيسية بتتحدّث لما الأدمن يعدّل.
 */
export async function loadHomePage(locale: Locale) {
  const [bannerSetting, tree, featured, all, purchase, profile, tSite] = await Promise.all([
    getHomeBannerSetting(),
    getCategoryTree(locale),
    listFeaturedProducts(locale),
    listAllProducts(locale),
    getPurchaseInfo(),
    getStoreProfile(),
    getTranslations("site"),
  ]);
  const storeName = profile.name[locale] || profile.name.ar || tSite("name");
  // الجدولة بتنحسب وقت توليد الصفحة (ISR كل 10 دقايق) ← البانر بيظهر/بيختفي خلال 10 دقايق من الموعد
  const banner = bannerView(bannerSetting, locale, await bannerHref(locale, bannerSetting), {
    now: new Date(),
    imageUrl: bannerSetting.imageKey ? publicUrl(bannerSetting.imageKey) : null,
  });

  return {
    storeName,
    banner,
    categories: tree.map((c) => ({
      id: c.id,
      name: c.name,
      imageUrl: c.imageUrl,
      href: { pathname: "/[category]", params: { category: c.slug } } satisfies AppHref,
    })),
    featured,
    newArrivals: newArrivals(all, featured),
    purchase,
    jsonLd: storeJsonLd({
      profile,
      locale,
      name: storeName,
      url: absoluteUrl(locale, "/"),
      logoUrl: profile.logoKey ? publicUrl(profile.logoKey) : null,
      searchUrl: absoluteUrl(locale, "/search"),
    }),
  };
}

export type HomePageData = Awaited<ReturnType<typeof loadHomePage>>;

function newArrivals<P extends { id: number; inStock: boolean; createdAt: number }>(
  all: readonly P[],
  featured: readonly { id: number }[],
): P[] {
  const shown = new Set(featured.map((p) => p.id));
  return all
    .filter((p) => p.inStock && !shown.has(p.id))
    .sort((a, b) => b.createdAt - a.createdAt || b.id - a.id)
    .slice(0, NEW_ARRIVALS_LIMIT);
}

/** هدف البانر ← رابط داخلي. منتج/تصنيف مش ظاهر بالمتجر ← null (البانر بدون زر) */
async function bannerHref(locale: Locale, banner: HomeBanner): Promise<AppHref | null> {
  if (!banner.enabled) return null;
  const { target } = banner;
  if (target.kind === "all") return "/products";

  if (target.kind === "product") {
    const product = await findListedProduct(locale, target.productId);
    return product ? { pathname: "/products/[slug]", params: { slug: product.slug } } : null;
  }

  for (const root of await getCategoryTree(locale)) {
    if (root.id === target.categoryId)
      return { pathname: "/[category]", params: { category: root.slug } };
    const child = root.children.find((c) => c.id === target.categoryId);
    if (child)
      return {
        pathname: "/[category]/[subcategory]",
        params: { category: root.slug, subcategory: child.slug },
      };
  }
  return null;
}

/** seo-page §2: عنوان ≤ 60 ووصف ≤ 155، canonical للرئيسية */
export async function homeMetadata(locale: Locale): Promise<Metadata> {
  const [t, tSite, profile] = await Promise.all([
    getTranslations("home"),
    getTranslations("site"),
    getStoreProfile(),
  ]);
  const store = profile.name[locale] || profile.name.ar || tSite("name");
  const title = truncate(t("metaTitle", { store }), 60);
  const description = truncate(t("metaDescription", { store }), 155);
  const url = absoluteUrl(locale, "/");

  return {
    // العنوان كامل بدون قالب الـ layout (إذا في)
    title: { absolute: title },
    description,
    alternates: { canonical: url },
    openGraph: { type: "website", title, description, url, siteName: store, locale },
  };
}
