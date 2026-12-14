<div align="center">

# SAM Kozmetik — Online Cosmetics Store

The online store of a physical cosmetics shop in Turkey: beauty products, medical and pharmacy products, herbs and supplements (~500 products).
**Arabic by default (RTL), mobile-first, with SEO as a core requirement.**

[![CI](https://github.com/ahmed-al-hatem/cosmetics/actions/workflows/ci.yml/badge.svg)](https://github.com/ahmed-al-hatem/cosmetics/actions/workflows/ci.yml)
![Next.js](https://img.shields.io/badge/Next.js-16-black?logo=next.js)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?logo=tailwindcss&logoColor=white)
![Postgres](https://img.shields.io/badge/Neon-Postgres-00E599?logo=postgresql&logoColor=white)

🌐 **Live:** [sam-kozmetik.vercel.app](https://sam-kozmetik.vercel.app)

</div>

---

## Contents

- [Overview](#overview)
- [Features](#features)
- [Tech stack](#tech-stack)
- [Architecture](#architecture)
- [Project structure](#project-structure)
- [Getting started](#getting-started)
- [Environment variables](#environment-variables)
- [Scripts](#scripts)
- [Database](#database)
- [Testing and CI](#testing-and-ci)
- [Business rules](#business-rules)
- [Security](#security)
- [Deployment](#deployment)
- [Documentation](#documentation)

---

## Overview

| | |
|---|---|
| **Customers** | Mostly Arabs living in Turkey |
| **Languages** | Arabic (default, no URL prefix); Turkish and English are prepared in the routing |
| **Currency** | Prices are entered in USD (cents); customers always pay in TRY (integer). Visitors can display prices in USD |
| **Payment** | Bank transfer (with receipt upload), WhatsApp orders, cash on delivery (off by default) |
| **Admin** | Two admins with equal permissions; every change records who made it |
| **Operations** | Deliberately simple: no POS, no accounting integration, no Redis |

## Features

### 🛍️ Storefront

- **Catalog:** two-level categories, brands, products with sizes (variants), featured and related products, best sellers.
- **Arabic URLs** for SEO pages (`/عناية-بالبشرة/سيروم`, `/منتجات/<slug>`, `/ماركات/<slug>`) and ASCII URLs for functional pages (`/cart`, `/checkout`, `/order/<token>`).
- **Filters, sort and pagination** in the URL (`nuqs`) while pages stay static (SSG/ISR).
- **Arabic-aware search** (`pg_trgm`) that ignores diacritics and spelling variants, and matches a brand's Arabic name.
- **Cart** stored in the browser (`variantId + quantity` only) and always priced on the server with the same logic as order creation.
- **Guest checkout** by phone, shipping priced per province, price-change detection before confirmation, Turnstile protection.
- **Order page** `/order/<token>` without sign-in: status, payment countdown, bank-transfer receipt upload (compressed in the browser).
- **Order tracking** by order number + phone, with an attempt limit.
- **Customer accounts:** sign-up, password reset by email, order history, address book.
- **₺ / $ toggle** for display only, without turning any page dynamic.
- **Content pages:** the legal pages (privacy, returns, distance sales, KVKK) and free pages the owner writes in Markdown.
- **SEO:** JSON-LD (`Product`, `BreadcrumbList`, `Organization`, `LocalBusiness`, `WebSite`), `sitemap.xml`, `robots.txt`, canonicals and real 404s.

### 🧑‍💼 Admin dashboard (`/admin`)

- **Overview:** sales and orders per period (today / week / month) with comparison, daily chart, best sellers and a "needs action" list.
- **Orders:** list with tabs, search and filters; order page with allowed transitions only; receipt review; payment deadline extension; Excel export.
- **Products:** full form (draft / publish) with image upload and processing (WebP, EXIF stripped), sizes, stock, expiry dates and an AI writing assistant.
- **Excel import:** a dry-run check that writes nothing, then an import in one transaction, with an error file.
- **Categories and brands:** ordering, archiving, images and logos.
- **Inventory:** summary, manual adjustments with a type and a note, near-expiry batches, movement log.
- **Settings:** store profile, exchange rate, payment methods and reservation windows, bank accounts, home banner (with schedule and live preview), shipping zones and rates, Telegram notifications, AI settings, admin accounts.

### 🔔 Notifications and background jobs

- **Telegram:** new order, receipt uploaded, low stock, reservation about to expire.
- **Cron:** `GET /api/cron/expire-orders` every 15 minutes cancels unpaid orders past their deadline and releases the reserved stock.

## Tech stack

| Layer | Tool |
|---|---|
| Framework | **Next.js 16** (App Router) + **TypeScript strict** — Server Components and Server Actions |
| UI | **Tailwind CSS v4** + **shadcn/ui** (logical properties only: `ms-` `pe-` `start-`…) — identity in [`DESIGN.md`](DESIGN.md) |
| i18n | **next-intl** (`ar` default; `tr` and `en` later) |
| Database | **Neon Postgres** (eu-central-1) via **Drizzle ORM** and `neon-serverless` (Pool/WebSocket for interactive transactions) |
| Auth | **Better Auth** + Admin plugin |
| Validation | **Zod** (Arabic messages) |
| State | **Zustand** (cart only), **nuqs** (URL filters), **react-hook-form** |
| Storage | **Cloudflare R2** — a public bucket for images and a private bucket for receipts (5-minute signed URLs) |
| Images | **sharp** |
| Bot protection | **Cloudflare Turnstile** |
| Email | **Resend** REST API (password reset) |
| Notifications | **Telegram Bot API** |
| AI | Any OpenAI-compatible Chat Completions API (Gemini in production) |
| Spreadsheets | **exceljs** (server only) |
| Hosting | **Vercel** (fra1) — the code also runs on a plain VPS |

## Architecture

```mermaid
flowchart LR
    U[Customer / Admin] -->|HTTPS| P[proxy.ts<br/>next-intl + currency]
    P --> S[Storefront pages<br/>SSG / ISR]
    P --> A[Admin dashboard<br/>requireAdminPage]
    S --> SA[Server Actions<br/>Zod + ActionResult]
    A --> SA
    SA --> F[features/*/server<br/>business logic]
    F --> DB[(Neon Postgres<br/>Drizzle)]
    F --> R2[(Cloudflare R2)]
    F --> TG[Telegram]
    F --> RS[Resend]
    F --> AI[AI API]
    CRON[Scheduler] -->|Bearer CRON_SECRET| C[api/cron/expire-orders]
    C --> F
```

**Key principles:**

- **Layering enforced by ESLint:** `app/` is routing only, `utils/` is pure, `lib/` is infrastructure and never imports `features/`, business logic lives in `features/<domain>/server`.
- **Every Server Action** returns a uniform `ActionResult<T, Codes>`; known errors extend `AppError`, and every error code has a translation in `messages/ar.json`.
- **Public pages are static (●)** and refresh on dashboard edits through `updateTag` and `revalidateLocalePath`.
- **Money and stock** change inside transactions with row locks (`FOR UPDATE`) taken in a fixed order to avoid deadlocks.

## Project structure

```text
src/
├── app/
│   ├── [locale]/
│   │   ├── (store)/          # Storefront: home, categories, product, cart, checkout, order, account…
│   │   └── (admin)/admin/    # Dashboard: orders, products, inventory, settings, pages…
│   ├── api/auth/[...all]/    # Better Auth
│   ├── api/cron/expire-orders/
│   └── sitemap.ts · robots.ts
├── features/<domain>/        # catalog, cart, checkout, orders, payments, inventory, settings, auth, content…
│   ├── server/               # business logic + server actions
│   ├── components/
│   └── schemas.ts            # Zod, shared by the form and the server
├── components/               # ui (shadcn) · layout · states · admin · seo · price · promo
├── lib/                      # auth, storage, telegram, turnstile, email, ai, spreadsheet
├── utils/                    # pure functions: money, format, arabic, currency…
├── config/                   # env.ts, csp.ts, cache-tags, site
├── i18n/                     # routing, navigation, revalidate
├── db/                       # schema.ts, index.ts, seed/, scripts/
└── proxy.ts                  # next-intl + /admin redirect (UX, not security)
messages/ar.json              # all UI text
drizzle/                      # migrations
content/legal/ar/             # first published text of the legal pages (seed)
docs/                         # brief, roadmap, design, launch
```

## Getting started

### Requirements

- **Node.js 24**
- **pnpm 11**
- A **Neon** project with two branches: `production` and `test`
- A **Cloudflare** account (R2 + Turnstile)

### Steps

```bash
# 1. Clone and install
git clone https://github.com/ahmed-al-hatem/cosmetics.git
cd cosmetics
pnpm install

# 2. Environment variables
cp .env.example .env.local
# then fill in the values (see below)

# 3. Prepare the test database (migrations + seed)
pnpm db:test:reset

# 4. Run
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000). The dashboard is at `/admin`, using the admin account from `ADMIN_EMAIL` / `ADMIN_PASSWORD`.

> **Tip:** locally, use Cloudflare's Turnstile test keys and point `DATABASE_URL` at the `test` branch while developing.

## Environment variables

Only [`src/config/env.ts`](src/config/env.ts) reads `process.env`. Every variable is validated, and a production boot fails if any is missing or invalid (the error names the variable, never its value). The full list with comments is in [`.env.example`](.env.example).

| Variable | Required | Description |
|---|:-:|---|
| `DATABASE_URL` | ✅ | Neon `production` branch (pooled) |
| `DATABASE_URL_TEST` | tests | Neon `test` branch |
| `BETTER_AUTH_SECRET` · `BETTER_AUTH_URL` | ✅ | Auth secret (32+ chars) and site URL |
| `BETTER_AUTH_TRUSTED_ORIGINS` | — | Extra origins, comma-separated |
| `ADMIN_EMAIL` · `ADMIN_PASSWORD` | seed | First admin account |
| `NEXT_PUBLIC_SITE_URL` | ✅ | Public site URL |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` · `TURNSTILE_SECRET_KEY` | ✅ | Cloudflare Turnstile |
| `R2_ACCOUNT_ID` · `R2_ACCESS_KEY_ID` · `R2_SECRET_ACCESS_KEY` | ✅ | Cloudflare R2 credentials |
| `R2_PUBLIC_BUCKET` · `R2_PRIVATE_BUCKET` · `R2_PUBLIC_URL` | ✅ | Public and private buckets |
| `CRON_SECRET` | ✅ | Protects the cron route |
| `TELEGRAM_BOT_TOKEN` | — | Store notifications |
| `RESEND_API_KEY` · `EMAIL_FROM` | — | Password-reset email (both or neither) |
| `AI_API_KEY` · `AI_BASE_URL` · `AI_MODEL` · `AI_FALLBACK_MODEL` · `AI_REASONING_EFFORT` | — | Fallbacks for the dashboard's AI settings |
| `CSP_ENFORCE` | — | `true` enforces the CSP instead of Report-Only |

> ⚠️ Never commit `.env*.local` files.

## Scripts

| Command | Purpose |
|---|---|
| `pnpm dev` | Development server |
| `pnpm build` · `pnpm start` | Production build and server |
| `pnpm typecheck` | Type check (TypeScript 7) |
| `pnpm lint` · `pnpm lint:fix` | ESLint (enforces layering and RTL rules) |
| `pnpm format` · `pnpm format:check` | Prettier |
| `pnpm test` | All tests |
| `pnpm test:unit` | Unit tests (no database) |
| `pnpm test:int` | Integration tests against the Neon `test` branch |
| `pnpm db:generate` | Generate a migration from `schema.ts` |
| `pnpm db:migrate` | Apply migrations (**production only after approval**) |
| `pnpm db:seed` | Base data: provinces and districts, settings, admin, legal pages |
| `pnpm db:seed:pages` | Legal pages only |
| `pnpm db:test:reset` | Reset the `test` branch |
| `pnpm r2:smoke` | Real R2 round trip (put → get → delete) |
| `pnpm launch:ready` | Launch readiness: production DB (read-only) + legal texts |
| `pnpm launch:site <url>` | Live site check: headers, sitemap, 404s, `/admin` and cron protection |

## Database

- **Schema:** single source of truth in [`src/db/schema.ts`](src/db/schema.ts); migrations in [`drizzle/`](drizzle).
- **Neon branches:**

  | Branch | Variable | Used for |
  |---|---|---|
  | `production` (default) | `DATABASE_URL` | The live store |
  | `test` | `DATABASE_URL_TEST` | Integration tests and experiments |

- **Schema changes** go to `test` first and reach `production` only after the owner approves. Old migrations are never edited.
- **Sensitive logic** (orders, inventory, money) is tested against a real database, never mocks — mocks hide race conditions.

## Testing and CI

- `*.test.ts` — fast unit tests, no database.
- `*.int.test.ts` — integration tests against the `test` branch (run serially).
- **Money and inventory logic:** the test is written first.

**CI pipeline** ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) on every push to `main`:

```text
typecheck → lint → test:unit → db:test:reset → build → test:int
```

It needs the GitHub secret `DATABASE_URL_TEST`. The Husky pre-commit hook runs `eslint --fix` and `prettier --write` on staged files only.

## Business rules

<details>
<summary><b>💰 Money</b></summary>

- Prices are stored in USD **cents (integers)** — no floats for any amount, ever.
- TRY is **always an integer**, converted with `usdCentsToTry()` (rounds up) **per unit**, then multiplied by quantity.
- The active exchange rate is the latest row in `exchange_rates`; the order copies it at creation.
- The client sends only `variantId + quantity`; the server computes everything.

</details>

<details>
<summary><b>📦 Inventory</b></summary>

- Any change to `stockOnHand` or `stockReserved` goes through `features/inventory/server/movements.ts` only, and writes a `stock_movements` row in the same transaction.
- Available = `stockOnHand − stockReserved`.

| Event | On hand | Reserved | Movement type |
|---|:-:|:-:|---|
| Order created | 0 | +qty | `order_reserved` |
| Cancelled before shipping | 0 | −qty | `order_released` |
| Shipped | −qty | −qty | `order_shipped` |
| Returned | +qty | 0 | `order_returned` |

</details>

<details>
<summary><b>🧾 Orders</b></summary>

- Allowed transitions live in `ORDER_TRANSITIONS`; anything else is rejected on the server, and every status change writes an `order_status_history` row.
- Bank transfer and WhatsApp start at `awaiting_payment`; cash on delivery starts at `new`.
- The reservation window comes from settings (48 h by default); the cron cancels late orders **unless** a receipt is waiting for review.
- Shipping requires a carrier and a tracking number; cancelling requires a reason.
- Anti-spam: 5 orders per phone and 10 per IP per hour; an `idempotencyKey` prevents duplicate orders.

</details>

<details>
<summary><b>⚖️ Compliance</b></summary>

- Mandatory consent to the distance sales contract, preliminary information form and KVKK (`termsAcceptedAt`, `kvkkAcceptedAt`).
- No therapeutic or medical claims in UI copy; AI-generated text is checked before it is shown.

</details>

## Security

- **Security headers** on every path from [`src/config/csp.ts`](src/config/csp.ts): a static CSP (enforced in production), HSTS, `nosniff`, `Referrer-Policy`, `Permissions-Policy`.
- **Roles are checked on the server** in every admin page and action (`requireAdminPage` / `requireAdmin`); `proxy.ts` is UX only.
- **Rate limiting** in Better Auth, stored in the database (5 sign-in / sign-up attempts per 10 minutes per IP).
- **File types** come from magic bytes only; receipts live in a private bucket that is never made public.
- **The AI API key** entered in the dashboard is sealed with AES-256-GCM and never leaves the server.
- **Post-login redirects** go through `safeNextPath()` to prevent open redirects.

## Deployment

- **Production:** Vercel, region `fra1`; Neon in `eu-central-1`.
- **Portable:** no Vercel-only feature without an equivalent, so it also runs on a VPS (with `proxy_set_header X-Forwarded-For $remote_addr;` in nginx).
- **Cron:** any scheduler (cron-job.org, crontab…) calls:

  ```bash
  curl -H "Authorization: Bearer $CRON_SECRET" https://<domain>/api/cron/expire-orders
  ```

- **Full launch steps:** [`docs/LAUNCH.md`](docs/LAUNCH.md) (Arabic: [`docs/LAUNCH.ar.md`](docs/LAUNCH.ar.md)).

## Documentation

| File | Contents |
|---|---|
| [`CLAUDE.md`](CLAUDE.md) | Fixed rules and decisions (the main reference for developers) |
| [`DESIGN.md`](DESIGN.md) | Design system: colors, type, spacing, components |
| [`docs/PROJECT-BRIEF.md`](docs/PROJECT-BRIEF.md) | Goal and current status |
| [`docs/ROADMAP.md`](docs/ROADMAP.md) | Phases and sessions |
| [`docs/design/README.md`](docs/design/README.md) | Screen design guide |
| [`docs/LAUNCH.md`](docs/LAUNCH.md) | Launch steps and current setup |
| [`docs/AI-AGENT.md`](docs/AI-AGENT.md) | AI agent plan |

---

<div align="center">

Private project — all rights reserved © SAM Kozmetik

</div>
