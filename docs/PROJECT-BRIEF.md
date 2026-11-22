# Project brief — Cosmetics Store

Read after `CLAUDE.md`. `CLAUDE.md` holds the rules; this file holds the goal, the status and what is next (`docs/ROADMAP.md`). The store's design is in `docs/design/` (start with its `README.md`).
The repo is the source of truth: if this file and the code disagree, trust the code and fix this file.

## Goal

Online store (MVP) for a physical cosmetics shop in Turkey: beauty, medical/pharmacy (no prescription medicines), herbs and supplements — ~500 products. Customers are mostly Arabs living in Turkey.

- Arabic by default, RTL, mobile-first; prepared for Turkish and English.
- Strong SEO is a core requirement, not an extra.
- Two admins, separate accounts, equal permissions; every change records who made it.
- Simple to run: no POS, no accounting integration, no Redis.

## Decisions not spelled out in CLAUDE.md

- The initial exchange rate of 50.0000 (seed) was set deliberately.
- Customers pay in TRY. TRY is the default display in Turkey; visitors can switch to USD.
- Guest checkout by phone, **and** customer accounts are part of the MVP (orders, saved addresses).
- COD exists but is off by default.
- Catalog: categories have 2 levels, variants are optional, expiry batches are admin-only, products can be featured and have related products. Brands are managed by the admins in the dashboard.
- Excel import of products is part of the MVP.
- The receipts bucket is never made public.
- Legal texts and real store profile values come from the owner. Never invent them.
- The store is named **SAM Kozmetik**. Its design (storefront on mobile, dashboard on desktop and mobile) is the owner's canvas, copied to `docs/design/canvas/`. Session 5.1 turned it into `DESIGN.md` (repo root) and the tokens in `globals.css`; the storefront on desktop is a wide responsive layout (owner, 2026-11-17). `docs/design/reference-iherb.md` is only an inspiration reference from another store's site.
- Where the build differs from the canvas (2026-11-17): checkout keeps the three required address fields; no "replace" button on a receipt under review; tracking by order number + phone is added with an attempt limit; products get `usage` and `ingredients` fields. Details and open points: `docs/design/README.md`.

## Working rules

- Locally: `pnpm test:unit` plus only the integration file you touched (`pnpm vitest run --project int <file>`). The full suite runs in CI — the local connection to Neon is slow.
- No auto mode for anything that touches production or git history.
- Migrations: `test` first, production only after the owner approves.

## Status (2026-11-22)

- **Live** on `https://sam-kozmetik.vercel.app` since 2026-11-21 (no custom domain yet). Phases 5–8 are done; phase 9 (launch) is in progress — what is left is listed in `docs/ROADMAP.md` → Phase 9.
- Phase 10 started: search field RTL fix, labelled WhatsApp/call buttons on the admin order page, light mode only, the AI writing assistant on the product form and the AI settings page (`/admin/settings/ai`). Next session: **10.1 content pages in the dashboard** (legal texts first). AI agent plan: `docs/AI-AGENT.md`.
- Legal texts: edited and published from `/admin/pages` (session 10.1). The Arabic drafts (`docs/legal-drafts/ar/`) sit there as unpublished edits waiting for the owner's review, the company data and a lawyer; the live pages still show placeholders.
- Production data: one admin, one test bank account named `TEST`, seed shipping prices, one product. The test customer account from development was deleted (owner, 2026-11-21).

## History — status on 2026-11-17

Done — phase 4 foundation (`docs/phases/phase-4-foundation.md`) plus a full review:

- Schema and migrations 0000–0004, applied and seeded on both `production` and `test` (checked 2026-11-17: 5 migrations, 81 provinces, one exchange rate, no products or orders yet). 0004 (session 6.2) adds nullable `usage` and `ingredients` to `product_translations`.
- Order, payment, inventory and settings server logic, with tests.
- Cart store and server-side pricing.
- Env validation, security headers and CSP (Report-Only), the cron route, CI.
- `revalidateLocalePath`, `next` 16.4.6, `zod` 4.6.7.
- Session 5.1: `DESIGN.md`, tokens and IBM Plex Sans Arabic (`next/font`), shadcn components, the store shell (shipping strip, header, bottom tabs, footer) and shared states (banner, empty state, toast via `sonner`).

- Session 5.2: Better Auth route (`/api/auth/[...all]`), `/login` form, sign-out, `?next=` validated against open redirects. Checked in the browser on the `test` branch: admin → `/admin`, customer → 404, 429 after 5 sign-in requests per 10 min, `?next=https://evil.example` ignored.

Not built:

- Sign-up and the customer account (7.5).
- Every storefront page (home is a placeholder), `sitemap.ts`, `robots.ts`.
- The admin dashboard (placeholder home only).
- Currency switch, a shipping quote for checkout (shipping is computed only inside `createOrder`).

Deployed 2026-11-21 on `https://sam-kozmetik.vercel.app` (Vercel project `sam-kozmetik`, no custom domain yet) — see `docs/LAUNCH.md` → Current setup.

## After deploy

Step by step in `docs/LAUNCH.md`; `pnpm launch:ready` (production DB + legal texts) and `pnpm launch:site https://<domain>` (the live site) check most of these.

- `rate_limit` keys hold real IPs, not `no-trusted-ip`.
- Real Turnstile keys (local uses Cloudflare's test keys).
- `BETTER_AUTH_TRUSTED_ORIGINS` if there is a second domain.
- `CSP_ENFORCE=true` once the production console is clean and the owner approves.
- Real legal texts and `store_profile`.
- A scheduler calling `/api/cron/expire-orders` every 15 minutes.
- Email (password reset): add the store domain in Resend (region `eu-west-1`), put its DNS records (DKIM, SPF/MX on the `send` subdomain) at the DNS provider, wait for "verified"; create a production sending-only key restricted to that domain; set `RESEND_API_KEY` and `EMAIL_FROM` (`SAM Kozmetik <no-reply@<domain>>`) on Vercel and redeploy; a real reset from `/forgot-password` arrives in the inbox (not spam). Then delete the dev key `sam-kozmetik-dev` (sandbox sender `onboarding@resend.dev`, `.env.local` only).
