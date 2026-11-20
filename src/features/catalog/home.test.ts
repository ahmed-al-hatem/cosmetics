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

const at = { now: new Date("2026-12-05T12:00:00Z"), imageUrl: null };

describe("bannerView", () => {
  it("النص باللغة وإلا العربي، الاختياري الناقص null، والشكل الافتراضي لصف قديم", () => {
    expect(bannerView(banner, "tr", "/products", at)).toEqual({
      badge: "عرض الأسبوع",
      headline: "خصم 15%",
      title: "C vitamini serumunda",
      note: null,
      cta: "تسوّق العرض",
      href: "/products",
      theme: "brand",
      align: "start",
      size: "compact",
      button: "light",
      image: null,
    });
  });

  it("الشكل والصورة المحفوظين", () => {
    const view = bannerView(
      {
        ...banner,
        theme: "sale",
        align: "center",
        size: "large",
        button: "buy",
        imageLayout: "side",
      },
      "ar",
      null,
      { ...at, imageUrl: "https://cdn.test/banners/x.webp" },
    );
    expect(view).toMatchObject({
      theme: "sale",
      align: "center",
      size: "large",
      button: "buy",
      image: { url: "https://cdn.test/banners/x.webp", layout: "side" },
    });
  });

  it("معطّل أو بدون عنوان/زر ← مخفي", () => {
    expect(bannerView({ ...banner, enabled: false }, "ar", null, at)).toBeNull();
    expect(bannerView({ ...banner, title: { ar: " " } }, "ar", null, at)).toBeNull();
    expect(bannerView({ ...banner, cta: { ar: "" } }, "ar", null, at)).toBeNull();
  });

  it("برا الجدولة ← مخفي", () => {
    const window = { startsAt: "2026-12-01T06:00:00.000Z", endsAt: "2026-12-08T06:00:00.000Z" };
    expect(bannerView({ ...banner, ...window }, "ar", null, at)).not.toBeNull();
    expect(
      bannerView({ ...banner, ...window }, "ar", null, {
        ...at,
        now: new Date("2026-11-30T00:00:00Z"),
      }),
    ).toBeNull();
    expect(
      bannerView({ ...banner, ...window }, "ar", null, {
        ...at,
        now: new Date("2026-12-09T00:00:00Z"),
      }),
    ).toBeNull();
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
