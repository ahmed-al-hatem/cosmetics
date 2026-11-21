/**
 * فحص الموقع المنشور (المرحلة 9): pnpm launch:site https://<domain>
 *
 * بيجيب صفحات ومسارات قليلة (بدون متابعة التحويلات، بدون كوكيز، ما بيكتب شي) وبيفحص الهيدرات،
 * robots/sitemap، إنه tr/en مطفيين، الـ 404، حماية /admin والـ cron. القواعد بـ ./launch/checks.ts.
 */

import {
  SITE_PROBES,
  evaluateSite,
  formatChecks,
  summarize,
  type SiteProbe,
  type SiteResponse,
  type SiteResponses,
} from "./launch/checks";

const arg = process.argv[2];
let site: URL;
try {
  site = new URL(arg ?? "");
  if (site.protocol !== "https:" && site.protocol !== "http:") throw new Error();
} catch {
  console.error("Usage: pnpm launch:site https://<domain>");
  process.exit(2);
}

async function probe(url: string): Promise<SiteResponse> {
  const res = await fetch(url, {
    redirect: "manual",
    cache: "no-store",
    headers: { "user-agent": "sam-kozmetik-launch-check" },
  });
  const headers: Record<string, string> = {};
  res.headers.forEach((v, k) => (headers[k] = v));
  return { status: res.status, headers, body: await res.text() };
}

const origin = site.origin;
const entries = await Promise.all(
  (Object.keys(SITE_PROBES) as SiteProbe[]).map(
    async (k) => [k, await probe(origin + SITE_PROBES[k])] as const,
  ),
);
const responses = {
  ...Object.fromEntries(entries),
  insecureHome:
    site.protocol === "https:" ? await probe(origin.replace(/^https:/, "http:") + "/") : null,
} as SiteResponses;

console.log(`Launch site check: ${origin}\n`);
const checks = evaluateSite(responses, origin);
console.log(formatChecks(checks));
const { failed, warnings } = summarize(checks);
console.log(`\n${failed} to fix, ${warnings} warnings`);
process.exit(failed ? 1 : 0);
