import { describe, expect, it } from "vitest";
import {
  evaluateReadiness,
  evaluateSite,
  legalPageIssues,
  summarize,
  type Check,
  type ReadinessSnapshot,
  type SiteResponse,
  type SiteResponses,
} from "./checks";

const NOW = new Date("2026-11-21T12:00:00Z");

function ready(over: Partial<ReadinessSnapshot> = {}): ReadinessSnapshot {
  return {
    migrations: { applied: 6, expected: 6 },
    activeAdmins: 2,
    exchangeRate: { usdToTry: "41.2000", createdAt: new Date("2026-11-20T09:00:00Z") },
    storeProfile: {
      name: "SAM Kozmetik",
      phone: "+905551112233",
      whatsapp: "+905551112233",
      email: "info@example.com",
      address: "إسطنبول",
    },
    paymentMethods: { bank_transfer: true, whatsapp: true, cod: false },
    activeBankAccounts: 1,
    telegramChatId: "-100123",
    shippingRates: 12,
    provincesWithoutZone: 0,
    activeProducts: 40,
    rateLimitKeys: { total: 3, noTrustedIp: 0 },
    legalPages: ["kvkk", "distance-sales", "returns", "privacy"].map((slug) => ({
      slug,
      status: "published",
      body: "نص نهائي",
      hasDraft: false,
    })),
    ...over,
  };
}

const level = (checks: Check[], label: string) => checks.find((c) => c.label === label)?.level;

describe("evaluateReadiness", () => {
  it("a fully prepared store has no failures or warnings", () => {
    expect(summarize(evaluateReadiness(ready(), NOW))).toEqual({ failed: 0, warnings: 0 });
  });

  it("fails on pending migrations, no admin, no rate, empty name and placeholder legal texts", () => {
    const checks = evaluateReadiness(
      ready({
        migrations: { applied: 5, expected: 6 },
        activeAdmins: 0,
        exchangeRate: null,
        storeProfile: { name: " ", phone: "", whatsapp: "", email: "", address: "" },
        legalPages: [
          { slug: "kvkk", status: "published", body: "<!-- placeholder -->", hasDraft: false },
        ],
      }),
      NOW,
    );
    for (const label of [
      "Migrations applied",
      "Active admins",
      "Exchange rate",
      "Store name",
      "Legal texts",
      "WhatsApp orders",
    ]) {
      expect(level(checks, label), label).toBe("fail");
    }
    expect(level(checks, "Store contact details")).toBe("warn");
  });

  it("one admin and an old rate are warnings", () => {
    const checks = evaluateReadiness(
      ready({
        activeAdmins: 1,
        exchangeRate: { usdToTry: "41", createdAt: new Date("2026-11-01T00:00:00Z") },
      }),
      NOW,
    );
    expect(level(checks, "Active admins")).toBe("warn");
    expect(level(checks, "Exchange rate")).toBe("warn");
  });

  it("bank transfer needs a visible account; off → no check", () => {
    expect(level(evaluateReadiness(ready({ activeBankAccounts: 0 }), NOW), "Bank accounts")).toBe(
      "fail",
    );
    const off = evaluateReadiness(
      ready({
        activeBankAccounts: 0,
        paymentMethods: { bank_transfer: false, whatsapp: true, cod: false },
      }),
      NOW,
    );
    expect(level(off, "Bank accounts")).toBeUndefined();
  });

  it("no payment method at all fails", () => {
    const checks = evaluateReadiness(
      ready({ paymentMethods: { bank_transfer: false, whatsapp: false, cod: false } }),
      NOW,
    );
    expect(level(checks, "Payment methods")).toBe("fail");
  });

  it("rate-limit keys without a real IP fail; an empty table only warns", () => {
    expect(
      level(
        evaluateReadiness(ready({ rateLimitKeys: { total: 4, noTrustedIp: 1 } }), NOW),
        "Rate-limit keys",
      ),
    ).toBe("fail");
    expect(
      level(
        evaluateReadiness(ready({ rateLimitKeys: { total: 0, noTrustedIp: 0 } }), NOW),
        "Rate-limit keys",
      ),
    ).toBe("warn");
  });
});

describe("legalPageIssues", () => {
  const page = (
    slug: string,
    over: Partial<{ status: string; body: string; hasDraft: boolean }> = {},
  ) => ({ slug, status: "published", body: "نص نهائي", hasDraft: false, ...over });

  it("missing, disabled, placeholder and unfilled pages are issues", () => {
    const { issues } = legalPageIssues([
      page("kvkk", { body: "<!-- placeholder: soon -->\nقيد الإعداد" }),
      page("returns", { status: "disabled" }),
      page("privacy", { body: "البريد: [[بريد المتجر الرسمي]]" }),
    ]);
    expect(issues).toEqual([
      "kvkk: placeholder text",
      "distance-sales: missing (run pnpm db:seed:pages)",
      "returns: disabled",
      "privacy: unfilled [[ ]]",
    ]);
  });

  it("an unpublished draft is a warning only", () => {
    const pages = ["kvkk", "distance-sales", "returns", "privacy"].map((s) =>
      page(s, { hasDraft: s === "kvkk" }),
    );
    expect(legalPageIssues(pages)).toEqual({ issues: [], drafts: ["kvkk"] });
    expect(level(evaluateReadiness(ready({ legalPages: pages }), NOW), "Legal texts")).toBe("warn");
  });
});

const SITE = "https://samkozmetik.example";

function r(status: number, headers: Record<string, string> = {}, body = ""): SiteResponse {
  return { status, headers, body };
}

function site(over: Partial<SiteResponses> = {}): SiteResponses {
  return {
    home: r(
      200,
      {
        "content-security-policy": "default-src 'self'",
        "strict-transport-security": "max-age=31536000",
        "x-content-type-options": "nosniff",
        "referrer-policy": "strict-origin-when-cross-origin",
        "permissions-policy": "camera=(), microphone=(), geolocation=()",
      },
      `<html lang="ar" dir="rtl"><head><link rel="canonical" href="${SITE}"/></head></html>`,
    ),
    robots: r(200, {}, `User-Agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: ${SITE}/sitemap.xml`),
    sitemap: r(200, {}, `<urlset><url><loc>${SITE}</loc></url><url><loc>${SITE}/x</loc></url>`),
    turkish: r(404),
    english: r(404),
    missing: r(404),
    admin: r(307, { location: "/login?next=%2Fadmin" }),
    cron: r(401),
    auth: r(200),
    insecureHome: r(308, { location: `${SITE}/` }),
    ...over,
  };
}

describe("evaluateSite", () => {
  it("a correctly deployed site passes everything", () => {
    const checks = evaluateSite(site(), SITE);
    expect(checks.filter((c) => c.level !== "ok")).toEqual([]);
  });

  it("Report-Only CSP is a warning, missing CSP a failure", () => {
    const base = site().home;
    const reportOnly = {
      ...base,
      headers: {
        ...base.headers,
        "content-security-policy": "",
        "content-security-policy-report-only": "x",
      },
    };
    expect(level(evaluateSite(site({ home: reportOnly }), SITE), "CSP")).toBe("warn");
    const none = { ...base, headers: { ...base.headers, "content-security-policy": "" } };
    expect(level(evaluateSite(site({ home: none }), SITE), "CSP")).toBe("fail");
  });

  it("flags tr/en on, a soft 404, an open cron route and an unprotected /admin", () => {
    const checks = evaluateSite(
      site({ turkish: r(200), missing: r(200), cron: r(200), admin: r(200) }),
      SITE,
    );
    expect(level(checks, "/tr is off")).toBe("fail");
    expect(level(checks, "/en is off")).toBe("ok");
    expect(level(checks, "Unknown page → 404")).toBe("fail");
    expect(level(checks, "Cron route rejects no token")).toBe("fail");
    expect(level(checks, "/admin without a session → /login")).toBe("fail");
  });

  it("catches a wrong NEXT_PUBLIC_SITE_URL in canonical, robots and sitemap", () => {
    const wrong = "https://cosmetics.vercel.app";
    const home = site().home;
    const checks = evaluateSite(
      site({
        home: { ...home, body: home.body.replace(SITE, wrong) },
        robots: r(200, {}, `Sitemap: ${wrong}/sitemap.xml`),
        sitemap: r(200, {}, `<loc>${wrong}</loc>`),
      }),
      SITE,
    );
    expect(level(checks, "Canonical uses the site URL")).toBe("fail");
    expect(level(checks, "robots.txt")).toBe("fail");
    expect(level(checks, "sitemap.xml")).toBe("fail");
  });

  it("noindex, Disallow: / and a missing https redirect fail", () => {
    const home = site().home;
    const checks = evaluateSite(
      site({
        home: { ...home, headers: { ...home.headers, "x-robots-tag": "noindex" } },
        robots: r(200, {}, `Disallow: /\nSitemap: ${SITE}/sitemap.xml`),
        insecureHome: r(200),
      }),
      SITE,
    );
    expect(level(checks, "Indexable")).toBe("fail");
    expect(level(checks, "robots.txt allows crawling")).toBe("fail");
    expect(level(checks, "http → https")).toBe("fail");
  });
});
