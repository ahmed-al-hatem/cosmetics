/**
 * قواعد فحوصات الإطلاق (المرحلة 9) — pure، بدون شبكة ولا DB، حتى تنختبر.
 * - `evaluateReadiness`: لقطة من DB الـ production (مع الصفحات القانونية بـ `content_pages`) ← جاهزية المحتوى والإعدادات
 *   (`pnpm launch:ready`).
 * - `evaluateSite`: ردود الموقع المنشور ← الهيدرات، robots، sitemap، الحماية (`pnpm launch:site <url>`).
 */

import { hasUnfilledFields, isPlaceholderText, LEGAL_DOCS } from "@/features/content/pages";

export type CheckLevel = "ok" | "warn" | "fail";
export type Check = { level: CheckLevel; label: string; detail?: string };

const ok = (label: string, detail?: string): Check => ({ level: "ok", label, detail });
const warn = (label: string, detail?: string): Check => ({ level: "warn", label, detail });
const fail = (label: string, detail?: string): Check => ({ level: "fail", label, detail });

/* ═════════════════════════ جاهزية الـ DB والمحتوى ═════════════════════════ */

export type ReadinessSnapshot = {
  migrations: { applied: number; expected: number };
  activeAdmins: number;
  exchangeRate: { usdToTry: string; createdAt: Date } | null;
  storeProfile: {
    name: string;
    phone: string;
    whatsapp: string;
    email: string;
    address: string;
  };
  paymentMethods: { bank_transfer: boolean; whatsapp: boolean; cod: boolean };
  activeBankAccounts: number;
  telegramChatId: string;
  shippingRates: number;
  provincesWithoutZone: number;
  activeProducts: number;
  /** مفاتيح rate_limit (Better Auth و `track:`) — `noTrustedIp` = مفاتيح بدون IP حقيقي */
  rateLimitKeys: { total: number; noTrustedIp: number };
  /** الصفحات القانونية العربية بجدول `content_pages` (صفحات النظام) */
  legalPages: LegalPageSnapshot[];
};

export type LegalPageSnapshot = {
  slug: string;
  status: string;
  body: string;
  hasDraft: boolean;
};

/**
 * مشاكل النصوص القانونية: ناقصة، مش منشورة، نص مؤقت (`<!-- placeholder`)، أو خانات `[[ ]]`
 * ما تعبّت بالنص المنشور. `drafts` = صفحات إلها مسودة ما انشرت (تحذير).
 */
export function legalPageIssues(pages: LegalPageSnapshot[]): {
  issues: string[];
  drafts: string[];
} {
  const issues: string[] = [];
  for (const slug of LEGAL_DOCS) {
    const page = pages.find((p) => p.slug === slug);
    if (!page) issues.push(`${slug}: missing (run pnpm db:seed:pages)`);
    else if (page.status !== "published") issues.push(`${slug}: ${page.status}`);
    else if (isPlaceholderText(page.body)) issues.push(`${slug}: placeholder text`);
    else if (hasUnfilledFields(page.body)) issues.push(`${slug}: unfilled [[ ]]`);
  }
  return { issues, drafts: pages.filter((p) => p.hasDraft).map((p) => p.slug) };
}

const STALE_RATE_MS = 7 * 24 * 60 * 60 * 1000;

export function evaluateReadiness(s: ReadinessSnapshot, now: Date): Check[] {
  const out: Check[] = [];

  out.push(
    s.migrations.applied === s.migrations.expected
      ? ok("Migrations applied", `${s.migrations.applied}/${s.migrations.expected}`)
      : fail(
          "Migrations applied",
          `${s.migrations.applied}/${s.migrations.expected} — run pnpm db:migrate (owner approval)`,
        ),
  );

  // صاحب المتجر: أدمنين بحسابين منفصلين
  out.push(
    s.activeAdmins === 0
      ? fail("Active admins", "none — run pnpm db:seed with ADMIN_EMAIL/ADMIN_PASSWORD")
      : s.activeAdmins < 2
        ? warn("Active admins", `${s.activeAdmins} — the brief plans two separate accounts`)
        : ok("Active admins", String(s.activeAdmins)),
  );

  if (!s.exchangeRate) {
    out.push(fail("Exchange rate", "no row in exchange_rates"));
  } else {
    const age = now.getTime() - s.exchangeRate.createdAt.getTime();
    out.push(
      age > STALE_RATE_MS
        ? warn("Exchange rate", `${s.exchangeRate.usdToTry} — not updated for over 7 days`)
        : ok("Exchange rate", s.exchangeRate.usdToTry),
    );
  }

  const p = s.storeProfile;
  out.push(p.name.trim() ? ok("Store name") : fail("Store name", "empty — /admin/settings"));
  const missing = (["phone", "whatsapp", "email", "address"] as const).filter((k) => !p[k].trim());
  out.push(
    missing.length
      ? warn("Store contact details", `empty: ${missing.join(", ")} — /admin/settings`)
      : ok("Store contact details"),
  );

  const methods = (Object.keys(s.paymentMethods) as (keyof typeof s.paymentMethods)[]).filter(
    (m) => s.paymentMethods[m],
  );
  out.push(
    methods.length
      ? ok("Payment methods", methods.join(", "))
      : fail("Payment methods", "none enabled"),
  );
  if (s.paymentMethods.bank_transfer) {
    out.push(
      s.activeBankAccounts
        ? ok("Bank accounts", String(s.activeBankAccounts))
        : fail("Bank accounts", "bank transfer is on but no visible account — /admin/settings"),
    );
  }
  if (s.paymentMethods.whatsapp && !p.whatsapp.trim()) {
    out.push(fail("WhatsApp orders", "on, but store_profile.whatsapp is empty"));
  }

  out.push(
    s.telegramChatId.trim()
      ? ok("Telegram chat id")
      : warn("Telegram chat id", "empty — no new-order/receipt alerts"),
  );

  out.push(
    s.shippingRates === 0
      ? fail("Shipping rates", "none")
      : s.provincesWithoutZone > 0
        ? warn("Shipping rates", `${s.provincesWithoutZone} provinces have no zone`)
        : ok("Shipping rates", `${s.shippingRates} rows (check the seed prices with the owner)`),
  );

  out.push(
    s.activeProducts
      ? ok("Published products", String(s.activeProducts))
      : warn("Published products", "none yet"),
  );

  // بعد أول نشر: كل المفاتيح لازم تحمل IP حقيقي (CLAUDE.md → Security)
  const rl = s.rateLimitKeys;
  out.push(
    rl.noTrustedIp > 0
      ? fail(
          "Rate-limit keys",
          `${rl.noTrustedIp}/${rl.total} have no real IP ("no-trusted-ip" / "track:unknown") — check X-Forwarded-For`,
        )
      : rl.total === 0
        ? warn("Rate-limit keys", "no rows yet — sign in once on the live site, then re-run")
        : ok("Rate-limit keys", `${rl.total} keys, all with a real IP`),
  );

  const legal = legalPageIssues(s.legalPages);
  out.push(
    legal.issues.length
      ? fail("Legal texts", `${legal.issues.join("; ")} — edit them in /admin/pages`)
      : legal.drafts.length
        ? warn("Legal texts", `unpublished drafts: ${legal.drafts.join(", ")}`)
        : ok("Legal texts"),
  );

  return out;
}

/* ═════════════════════════ الموقع المنشور ═════════════════════════ */

export type SiteResponse = {
  status: number;
  headers: Record<string, string>;
  body: string;
};

/** المسارات اللي `launch-site.ts` بيجيبها (redirect: manual) */
export const SITE_PROBES = {
  home: "/",
  robots: "/robots.txt",
  sitemap: "/sitemap.xml",
  turkish: "/tr",
  english: "/en",
  missing: "/__launch-check-missing__",
  admin: "/admin",
  cron: "/api/cron/expire-orders",
  auth: "/api/auth/ok",
} as const;

export type SiteProbe = keyof typeof SITE_PROBES;
export type SiteResponses = Record<SiteProbe, SiteResponse> & {
  /** نفس الصفحة الرئيسية بـ http:// — `null` إذا الموقع مش https */
  insecureHome: SiteResponse | null;
};

const HSTS_MIN_AGE = 31_536_000;

function header(r: SiteResponse, name: string): string {
  return r.headers[name.toLowerCase()] ?? "";
}

export function evaluateSite(res: SiteResponses, siteUrl: string): Check[] {
  const origin = new URL(siteUrl).origin;
  const out: Check[] = [];
  const home = res.home;

  out.push(home.status === 200 ? ok("Home page", "200") : fail("Home page", `HTTP ${home.status}`));
  out.push(
    /<html[^>]*\blang="ar"[^>]*\bdir="rtl"/.test(home.body) ||
      /<html[^>]*\bdir="rtl"[^>]*\blang="ar"/.test(home.body)
      ? ok("Arabic RTL document")
      : fail("Arabic RTL document", '<html lang="ar" dir="rtl"> not found'),
  );
  const canonical = home.body.match(/<link[^>]*rel="canonical"[^>]*href="([^"]+)"/)?.[1] ?? "";
  out.push(
    canonical.startsWith(origin)
      ? ok("Canonical uses the site URL", canonical)
      : fail(
          "Canonical uses the site URL",
          canonical ? `${canonical} — check NEXT_PUBLIC_SITE_URL` : "missing",
        ),
  );

  // الهيدرات من config/csp.ts
  const enforced = header(home, "content-security-policy");
  const reportOnly = header(home, "content-security-policy-report-only");
  out.push(
    enforced
      ? ok("CSP", "enforced")
      : reportOnly
        ? warn("CSP", "Report-Only — set CSP_ENFORCE=true once the console is clean")
        : fail("CSP", "missing"),
  );
  const maxAge = Number(header(home, "strict-transport-security").match(/max-age=(\d+)/)?.[1] ?? 0);
  out.push(
    maxAge >= HSTS_MIN_AGE ? ok("HSTS", `max-age=${maxAge}`) : fail("HSTS", "missing or short"),
  );
  out.push(
    header(home, "x-content-type-options") === "nosniff"
      ? ok("X-Content-Type-Options")
      : fail("X-Content-Type-Options", "not nosniff"),
  );
  out.push(
    header(home, "referrer-policy") === "strict-origin-when-cross-origin"
      ? ok("Referrer-Policy")
      : fail("Referrer-Policy", header(home, "referrer-policy") || "missing"),
  );
  out.push(
    /camera=\(\)/.test(header(home, "permissions-policy"))
      ? ok("Permissions-Policy")
      : fail("Permissions-Policy", "missing"),
  );
  out.push(
    header(home, "x-powered-by")
      ? fail("X-Powered-By hidden", header(home, "x-powered-by"))
      : ok("X-Powered-By hidden"),
  );
  // نشر Preview على Vercel بيزيد noindex — على الدومين الحقيقي لازم ما يكون
  out.push(
    /noindex/i.test(header(home, "x-robots-tag"))
      ? fail("Indexable", "X-Robots-Tag: noindex — is this the production domain?")
      : ok("Indexable"),
  );

  if (res.insecureHome) {
    const loc = header(res.insecureHome, "location");
    out.push(
      [301, 302, 307, 308].includes(res.insecureHome.status) && loc.startsWith("https://")
        ? ok("http → https", `${res.insecureHome.status}`)
        : fail("http → https", `HTTP ${res.insecureHome.status}`),
    );
  }

  const robots = res.robots;
  out.push(
    robots.status === 200 && robots.body.includes(`Sitemap: ${origin}/sitemap.xml`)
      ? ok("robots.txt")
      : fail("robots.txt", `HTTP ${robots.status} or the sitemap line is not ${origin}`),
  );
  out.push(
    /^Disallow:\s*\/\s*$/m.test(robots.body)
      ? fail("robots.txt allows crawling", "Disallow: / blocks the whole site")
      : ok("robots.txt allows crawling"),
  );

  const locs = [...res.sitemap.body.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]!);
  const foreign = locs.filter((l) => !l.startsWith(origin));
  out.push(
    res.sitemap.status !== 200 || locs.length === 0
      ? fail("sitemap.xml", `HTTP ${res.sitemap.status}, ${locs.length} URLs`)
      : foreign.length
        ? fail("sitemap.xml", `${foreign.length} URLs outside ${origin} (e.g. ${foreign[0]})`)
        : ok("sitemap.xml", `${locs.length} URLs`),
  );

  // التركي والإنجليزي مطفيين لحد ما تجهز الترجمة
  for (const probe of ["turkish", "english"] as const) {
    out.push(
      res[probe].status === 404
        ? ok(`${SITE_PROBES[probe]} is off`, "404")
        : fail(`${SITE_PROBES[probe]} is off`, `HTTP ${res[probe].status}`),
    );
  }
  out.push(
    res.missing.status === 404
      ? ok("Unknown page → 404")
      : fail("Unknown page → 404", `HTTP ${res.missing.status} (soft 404?)`),
  );

  const adminLoc = header(res.admin, "location");
  out.push(
    [302, 303, 307, 308].includes(res.admin.status) && adminLoc.includes("/login")
      ? ok("/admin without a session → /login")
      : fail("/admin without a session → /login", `HTTP ${res.admin.status}`),
  );
  out.push(
    res.cron.status === 401
      ? ok("Cron route rejects no token", "401")
      : fail("Cron route rejects no token", `HTTP ${res.cron.status}`),
  );
  out.push(
    res.auth.status === 200
      ? ok("Better Auth route", "200")
      : fail("Better Auth route", `HTTP ${res.auth.status}`),
  );

  return out;
}

/* ═════════════════════════ الطباعة ═════════════════════════ */

const ICON: Record<CheckLevel, string> = { ok: "✓", warn: "!", fail: "✗" };

export function formatChecks(checks: Check[]): string {
  return checks
    .map((c) => `${ICON[c.level]} ${c.label}${c.detail ? ` — ${c.detail}` : ""}`)
    .join("\n");
}

export function summarize(checks: Check[]): { failed: number; warnings: number } {
  return {
    failed: checks.filter((c) => c.level === "fail").length,
    warnings: checks.filter((c) => c.level === "warn").length,
  };
}
