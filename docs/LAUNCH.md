# Launch runbook — phase 9

> Arabic copy for the owner: `docs/LAUNCH.ar.md` (this file is the reference — update it first, then the copy).

The order to take SAM Kozmetik live. Each step says **who** does it: the owner (accounts, DNS, real values) or Claude (code, checks).
Two scripts check the result, and both only read:

| Command | Checks |
|---|---|
| `pnpm launch:ready` | The production DB (inside a `read only` transaction), including the legal pages in `content_pages`: migrations, active admins, exchange rate, store profile, payment methods vs bank accounts / WhatsApp, Telegram chat id, shipping rates, published products, rate-limit keys, placeholder legal texts. `DB_TARGET=test` for the test branch. |
| `pnpm launch:site https://<domain>` | The live site: home 200 + `lang="ar" dir="rtl"`, canonical/robots/sitemap on the real domain, security headers (CSP, HSTS, nosniff, Referrer-Policy, Permissions-Policy, no `X-Powered-By`, no `noindex`), http → https, `/tr` and `/en` 404, an unknown page 404, `/admin` → `/login`, cron 401 without a token, `/api/auth/ok` 200. |

✗ = fix before launch, ! = a warning. Both exit 1 when something is ✗.

State on 2026-11-21 (`pnpm launch:ready` on production): 6/6 migrations, one admin, rate 50.0000 (seed), store profile empty, no bank account, WhatsApp orders on without a store number, no Telegram chat id, seed shipping prices, no products, four placeholder legal texts.

## Current setup (2026-11-21)

- No domain yet → the store launches first on `https://sam-kozmetik.vercel.app`; the domain, Resend and DNS steps wait until the owner buys it (DNS will be on Cloudflare).
- Vercel project `sam-kozmetik` (`prj_wF7cUHRjKlTSDFQv9hrkIpRehuXN`) is linked to GitHub `main`, Next.js, Node 24, functions in `fra1`. Vercel Authentication covers **previews only** (the default, everything except custom domains, would lock `*.vercel.app`). No deployment yet.
- Set by Claude: `NEXT_PUBLIC_SITE_URL` and `BETTER_AUTH_URL` = the vercel.app URL, `R2_PUBLIC_BUCKET=cosmetics-public`, `R2_PRIVATE_BUCKET=cosmetics-receipts` (Production + Preview); Cloudflare's public Turnstile test keys on Preview.
- Secrets are entered by the owner in the Vercel dashboard: step by step (Arabic) in `docs/LAUNCH-STEPS.ar.md`. R2 uses the owner's existing buckets `cosmetics-public` / `cosmetics-receipts`.
- **Live since 2026-11-21** (`bc21e5a`): `pnpm launch:site https://sam-kozmetik.vercel.app` → 0 to fix, 1 warning (CSP Report-Only). No runtime errors. Resend is not set (no domain): no password-reset email until then.
- Before step 8: the one Report-Only violation (`unsafe-eval` on `/checkout`, `/track`, `/login`) was Zod 4's JIT probe (`Function("")`) — fixed with `jitless: true` in `src/i18n/zod.ts` (2026-11-23). Check the live console is clean on those pages, then enforce.

## 1. Content and settings (owner, in `/admin`)

1. **Store profile** (`/admin/settings`): name, phone, WhatsApp, email, address, hours, social links.
2. **Payment**: at least one bank account (IBAN) if bank transfer stays on; WhatsApp orders need the store WhatsApp number. COD stays off unless the owner wants it.
3. **Exchange rate**: today's USD → TRY.
4. **Telegram**: create the bot with @BotFather (token → `TELEGRAM_BOT_TOKEN` on Vercel), add it to the store group, put the chat id in settings, press «رسالة تجريبية».
5. **Shipping prices**: the zones and desi tiers are still the seed's temporary values. There is no dashboard screen for them yet — the owner sends the real prices and Claude updates them (a short session; production writes need the owner's approval).
6. **Second admin**: run the seed once more with the second person's details (it only adds what is missing and promotes an existing account):
   ```powershell
   $env:ADMIN_EMAIL="<second admin email>"; $env:ADMIN_PASSWORD="<temporary password>"; pnpm db:seed
   ```
   The second admin then changes the password with «نسيت كلمة السر» (needs step 5 below).
7. **Products**: import with `/admin/products/import`, add photos, publish.
8. **Legal texts** (owner): `/admin/pages` → each of the four legal pages already holds the reviewed draft (from `docs/legal-drafts/ar/`). Fill every `[[ ]]`, check the preview, press «نشر». The first paragraph becomes the meta description. No redeploy — the live page updates on the next request.

Done when `pnpm launch:ready` shows no ✗ (the rate-limit line waits for step 7).

## 2. Cloudflare (owner)

1. **Turnstile**: add a widget (Managed) for the domain and `www.<domain>`. Site key → `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, secret → `TURNSTILE_SECRET_KEY`. Local and CI keep Cloudflare's test keys.
2. **R2**: the public bucket needs a public URL for product images — a custom domain such as `img.<domain>` (better than `r2.dev`, which Cloudflare rate-limits). That URL is `R2_PUBLIC_URL`. The receipts bucket stays private. Create an API token limited to the two buckets for production.

## 3. Vercel project (owner, Claude can guide)

1. Import `ahmed-al-hatem/cosmetics` from GitHub. Framework: Next.js, package manager: pnpm. The function region is pinned to **`fra1`** in `vercel.json` (next to Neon `eu-central-1`); a VPS ignores the file.
2. Environment variables — **Production** scope:

   | Variable | Value |
   |---|---|
   | `DATABASE_URL` | Neon `production`, pooled (`-pooler`) |
   | `BETTER_AUTH_SECRET` | new: `openssl rand -hex 32` (not the local one) |
   | `BETTER_AUTH_URL` | `https://<domain>` |
   | `NEXT_PUBLIC_SITE_URL` | `https://<domain>` (same as above, no trailing slash) |
   | `BETTER_AUTH_TRUSTED_ORIGINS` | `https://www.<domain>` only if `www` serves the site instead of redirecting |
   | `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | step 2.1 |
   | `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_PUBLIC_BUCKET`, `R2_PRIVATE_BUCKET`, `R2_PUBLIC_URL` | step 2.2 |
   | `TELEGRAM_BOT_TOKEN` | step 1.4 |
   | `RESEND_API_KEY`, `EMAIL_FROM` | step 5 (both or neither) |
   | `CRON_SECRET` | new: `openssl rand -hex 32` |
   | `CSP_ENFORCE` | leave unset until step 8 |

   Not on Vercel: `DATABASE_URL_TEST`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` (local scripts only).
   **Preview** scope: the same, except `DATABASE_URL` = the Neon `test` branch — a preview must never write orders to production.
3. A missing or bad variable fails the deploy at boot with every bad name listed (`src/instrumentation.ts`).
4. `NEXT_PUBLIC_*`, `CSP_ENFORCE` and `R2_PUBLIC_URL` are read at build time → changing them needs a redeploy.

## 4. Domain and DNS (owner)

1. In Vercel → Domains: add `<domain>` and `www.<domain>`, with `www` redirecting (308) to the apex.
2. Add the records Vercel shows at the DNS provider (apex `A`, `www` `CNAME`). Wait for the certificate.
3. `pnpm launch:site https://<domain>` — every line ✓ except CSP (Report-Only, a warning until step 8).

## 5. Email — password reset (Claude + owner)

1. Claude adds the domain in Resend (region `eu-west-1`) and lists its DNS records (DKIM `TXT`, `MX` + SPF `TXT` on the `send` subdomain). This needs the Resend connector authorized in Claude (`/mcp`) or the owner doing it in the Resend dashboard.
2. The owner adds the records at the DNS provider; wait for «Verified».
3. A production **sending-only** key restricted to that domain → `RESEND_API_KEY`; `EMAIL_FROM` = `SAM Kozmetik <no-reply@<domain>>`. Redeploy.
4. A real reset from `/forgot-password` reaches the inbox (not spam).
5. Delete the dev key `sam-kozmetik-dev` (sandbox sender, `.env.local` only).

## 6. Scheduler (owner)

[cron-job.org](https://cron-job.org) (free) — a job every 15 minutes:

- URL `https://<domain>/api/cron/expire-orders`, method `GET`
- Header `Authorization: Bearer <CRON_SECRET>`
- Expect `200` with JSON (`{"checked":0,"cancelled":0,"failed":0}`); a `401` means the secret differs from Vercel's.

On a VPS, crontab does the same: `*/15 * * * * curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://<domain>/api/cron/expire-orders`.

Image variants (issue #5): on Vercel, `vercel.json` already runs `/api/cron/image-variants` once a day (nothing to set up). On a VPS or without Vercel Cron, add a second daily job with the same header, e.g. `0 0 * * * curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://<domain>/api/cron/image-variants` (UTC). Expect `200` with a summary; `remaining: true` means call it again. `?dryRun=1` counts what is missing without writing.

## 7. Real test orders (owner + Claude)

On the live site, from a phone:

1. **Bank transfer**: order → upload a receipt on `/order/<token>` → Telegram alert → approve in `/admin/orders` → status `new`, payment `verified`.
2. **WhatsApp**: order → WhatsApp opens with the order → confirm in the dashboard with «مدفوع» or «عند الاستلام».
3. **COD**: only if the owner turns it on — order → status `new` directly.
4. Track one order on `/track` with its number + phone.
5. Cancel the test orders from the dashboard with a reason (the reservation is released) — never delete rows.
6. Sign in once, then `pnpm launch:ready`: the rate-limit line must show real IPs. If it shows `no-trusted-ip`, the client IP header is wrong (see CLAUDE.md → Security).

## 8. CSP enforcement (owner approves)

1. Browse the store and the dashboard (checkout with Turnstile, product images, receipt preview) with DevTools open: no `Content-Security-Policy-Report-Only` violations.
2. With the owner's approval: `CSP_ENFORCE=true` on Vercel (Production) → redeploy.
3. `pnpm launch:site https://<domain>` → `✓ CSP — enforced`, and the same pages still work.

## 9. After launch

- Google Search Console: verify the domain, submit `https://<domain>/sitemap.xml`.
- Turkish and English stay off (`enabledLocales` in `src/config/site.ts`) until their translations exist — `launch:site` checks `/tr` and `/en` are 404.
- Tick the items under "After deploy" in `docs/PROJECT-BRIEF.md` and mark phase 9 ✅ in `docs/ROADMAP.md`.
