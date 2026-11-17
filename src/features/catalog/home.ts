import type { HomeBanner, LocalizedText, StoreProfile } from "@/db/schema";
import type { Locale } from "@/config/site";
import type { AppHref } from "@/i18n/absolute-url";

/** الرئيسية (نقي — السيرفر والاختبارات): البانر بعد ما ينحلّ هدفه، و JSON-LD المتجر */

export type HomeBannerView = {
  badge: string | null;
  headline: string | null;
  title: string;
  note: string | null;
  cta: string;
  /** null ← الهدف مش ظاهر بالمتجر (منتج مؤرشف، تصنيف معطّل): البانر بدون زر */
  href: AppHref | null;
};

/** النص باللغة، وإلا العربي (الإلزامي) */
export function localized(text: LocalizedText | undefined, locale: Locale): string | null {
  if (!text) return null;
  return text[locale]?.trim() || text.ar.trim() || null;
}

/** null ← البانر مخفي (معطّل، أو العنوان/الزر فاضي) */
export function bannerView(
  banner: HomeBanner,
  locale: Locale,
  href: AppHref | null,
): HomeBannerView | null {
  const title = localized(banner.title, locale);
  const cta = localized(banner.cta, locale);
  if (!banner.enabled || !title || !cta) return null;
  return {
    badge: localized(banner.badge, locale),
    headline: localized(banner.headline, locale),
    title,
    note: localized(banner.note, locale),
    cta,
    href,
  };
}

/**
 * `Organization` + `LocalBusiness` (`HealthAndBeautyBusiness`) + `WebSite` مع `SearchAction`
 * (صندوق البحث بنتائج جوجل ← `/search?q=`) بـ `@graph` — seo-page §4.
 * الحقول الفاضية بـ store_profile (لسا ما تعبّت) ما بتطلع.
 */
export function storeJsonLd({
  profile,
  locale,
  name,
  url,
  logoUrl,
  searchUrl,
}: {
  profile: StoreProfile;
  locale: Locale;
  name: string;
  /** رابط الرئيسية المطلق */
  url: string;
  logoUrl: string | null;
  /** رابط صفحة النتائج المطلق بدون query */
  searchUrl: string;
}): Record<string, unknown> {
  const sameAs = Object.values(profile.social).filter((v): v is string => !!v);
  const address = localized(profile.address, locale);
  const hours = localized(profile.workingHours, locale);
  const organizationId = `${url}#organization`;

  const organization = compact({
    "@type": "Organization",
    "@id": organizationId,
    name,
    url,
    logo: logoUrl,
    email: profile.email,
    telephone: profile.phone,
    sameAs: sameAs.length ? sameAs : null,
  });
  const store = compact({
    "@type": "HealthAndBeautyBusiness",
    "@id": `${url}#store`,
    name,
    url,
    image: logoUrl,
    telephone: profile.phone,
    email: profile.email,
    address: address
      ? { "@type": "PostalAddress", streetAddress: address, addressCountry: "TR" }
      : null,
    hasMap: profile.mapUrl,
    openingHours: hours,
    currenciesAccepted: "TRY",
    parentOrganization: { "@id": organizationId },
  });

  const website = {
    "@type": "WebSite",
    "@id": `${url}#website`,
    name,
    url,
    inLanguage: locale,
    publisher: { "@id": organizationId },
    potentialAction: {
      "@type": "SearchAction",
      target: { "@type": "EntryPoint", urlTemplate: `${searchUrl}?q={search_term_string}` },
      "query-input": "required name=search_term_string",
    },
  };

  return { "@graph": [organization, store, website] };
}

/** بيشيل القيم الفاضية ("" / null / undefined) */
function compact(obj: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== "" && v != null));
}
