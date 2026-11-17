import { describe, expect, it } from "vitest";
import type { HomeBanner, StoreProfile } from "@/db/schema";
import { bannerView, storeJsonLd } from "./home";

const banner: HomeBanner = {
  enabled: true,
  badge: { ar: "عرض الأسبوع" },
  headline: { ar: "خصم 15%" },
  title: { ar: "على سيروم فيتامين سي", tr: "C vitamini serumunda" },
  cta: { ar: "تسوّق العرض" },
  target: { kind: "all" },
};

describe("bannerView", () => {
  it("النص باللغة وإلا العربي، والاختياري الناقص null", () => {
    expect(bannerView(banner, "tr", "/products")).toEqual({
      badge: "عرض الأسبوع",
      headline: "خصم 15%",
      title: "C vitamini serumunda",
      note: null,
      cta: "تسوّق العرض",
      href: "/products",
    });
  });

  it("معطّل أو بدون عنوان/زر ← مخفي", () => {
    expect(bannerView({ ...banner, enabled: false }, "ar", null)).toBeNull();
    expect(bannerView({ ...banner, title: { ar: " " } }, "ar", null)).toBeNull();
    expect(bannerView({ ...banner, cta: { ar: "" } }, "ar", null)).toBeNull();
  });
});

const profile: StoreProfile = {
  name: { ar: "SAM Kozmetik" },
  phone: "+905321234567",
  whatsapp: "",
  email: "",
  address: { ar: "إسطنبول، الفاتح" },
  workingHours: { ar: "" },
  social: { instagram: "https://instagram.com/sam" },
  footerText: { ar: "" },
};

describe("storeJsonLd", () => {
  it("Organization + LocalBusiness بدون الحقول الفاضية", () => {
    const ld = storeJsonLd({
      profile,
      locale: "ar",
      name: "SAM Kozmetik",
      url: "https://example.com/",
      logoUrl: null,
      searchUrl: "https://example.com/search",
    });
    const [org, store, website] = ld["@graph"] as Record<string, unknown>[];
    expect(org).toEqual({
      "@type": "Organization",
      "@id": "https://example.com/#organization",
      name: "SAM Kozmetik",
      url: "https://example.com/",
      telephone: "+905321234567",
      sameAs: ["https://instagram.com/sam"],
    });
    expect(store).toMatchObject({
      "@type": "HealthAndBeautyBusiness",
      address: { "@type": "PostalAddress", streetAddress: "إسطنبول، الفاتح", addressCountry: "TR" },
      currenciesAccepted: "TRY",
      parentOrganization: { "@id": "https://example.com/#organization" },
    });
    expect(store).not.toHaveProperty("email");
    expect(store).not.toHaveProperty("openingHours");
    expect(website).toMatchObject({
      "@type": "WebSite",
      url: "https://example.com/",
      potentialAction: {
        "@type": "SearchAction",
        target: {
          "@type": "EntryPoint",
          urlTemplate: "https://example.com/search?q={search_term_string}",
        },
        "query-input": "required name=search_term_string",
      },
    });
  });
});
