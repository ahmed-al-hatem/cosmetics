# CLAUDE.md — Cosmetics Store (MVP)

Online store for a physical cosmetics shop in Turkey: beauty products, medical/pharmacy products, herbs and supplements (~500 products).
The UI is **Arabic by default (RTL)**, mobile-first; customers are mostly Arabs living in Turkey.

> Read this whole file before any task. The decisions here are **fixed** — don't propose alternatives unless asked.
> Then read `docs/PROJECT-BRIEF.md` (goal, status) and `docs/ROADMAP.md` (remaining phases, one session each). UI work: `docs/design/README.md` first.

---

## Stack (locked — don't add libraries outside this list without asking)

| Layer | Tool | Notes |
|---|---|---|
| Framework | Next.js (App Router) + TypeScript strict | Server Components by default, Server Actions for mutations |
| UI | Tailwind CSS v4 + shadcn/ui | **Logical properties only**: `ms-` `me-` `ps-` `pe-` `start-` `end-` — `ml-` `mr-` `pl-` `pr-` `left-` `right-` are forbidden. `components.json` is hand-written (`rtl: true`, `utils` alias = `@/utils/cn`) — never run `shadcn init` (it writes `lib/utils.ts`); `shadcn add` is fine (check it imports `cn` from `@/utils/cn`, not the npm package `cn`). Tokens in `globals.css` follow **`DESIGN.md`** (repo root) — read it before any UI work |
| i18n | next-intl | `ar` is the default with no prefix; `tr` and `en` later. Routes and localized pathnames in `src/i18n/routing.ts` |
| DB | Neon Postgres (eu-central-1) | See **Database & Neon** below |
| ORM | Drizzle | Schema in `src/db/schema.ts` |
| DB driver | **`drizzle-orm/neon-serverless` (Pool/WebSocket)** | ⚠️ **`neon-http` is forbidden** — it doesn't support interactive transactions, and order creation needs them |
| Auth | Better Auth + Admin plugin | Users live in the `user` table in our DB. No Clerk / NextAuth / supabase-js / Neon Auth |
| Lint / format | ESLint (flat, `eslint-config-next`) + Prettier + Husky/lint-staged | ESLint enforces the layering and RTL rules (`eslint.config.mjs`). TS 7 has no JS API, so `typescript` is aliased to `@typescript/typescript6` (for typescript-eslint) and `@typescript/native` is TS 7 (provides `tsc`). Prettier skips `*.md` |
| Validation | Zod | All client input goes through a schema in `src/features/<domain>/schemas.ts` |
| Client state | Zustand | **The cart only** (`features/cart/store.ts`): `{ variantId, quantity }`, `persist` + `skipHydration`. No auth store (Better Auth session), filters live in the URL. One exception (owner, 2026-11-17, session 7.4): the last order's tracking token in plain `localStorage` (`features/orders/last-order.ts`, no store) |
| URL state | `nuqs` (approved 2026-11-17, session 6.1) | List filters/sort/page: parsers in `features/catalog/search-params.ts`, `<NuqsAdapter>` in the `(store)` layout. Client-only (shallow) — pages never read `searchParams` on the server (they stay ●). `useQueryStates` needs a `<Suspense>` whose fallback renders the default state (the HTML Google sees) |
| Forms | react-hook-form + `@hookform/resolvers` | `zodResolver` with the action's own schema (`z.input` / `z.output`) — see the `client-state` skill |
| Storage | Cloudflare R2 (S3 API) via `@aws-sdk/client-s3` + `@aws-sdk/s3-request-presigner` | Behind the `ObjectStorage` interface in `src/lib/storage.ts`. Public bucket for images, **private bucket** for bank-transfer receipts (5-minute signed URLs). Not Neon Object storage |
| Images | `sharp` | Product, category, banner images and brand logos, in `features/catalog/server/images.ts`; smaller WebP variants in `features/catalog/server/image-variants.ts`, served by the `next/image` loader `features/catalog/image-loader.ts` through `<StoreImage>` (see **Product images**). `pnpm-workspace.yaml` `allowBuilds: sharp: true` |
| Bot protection | Cloudflare Turnstile | On order creation and receipt upload |
| Markdown | `react-markdown` (approved 2026-11-17, session 6.5) | Content pages only (`features/content/components/markdown-body.tsx`): server-rendered on the storefront, and the live preview in the `/admin/pages` editor (`next/dynamic`, `ssr: false`). Raw HTML (and comments) skipped |
| Toasts | `sonner` (via `shadcn add sonner`, approved 2026-11-17) | Only through `useToast()` in `components/states/toast.tsx`; `<Toaster>` lives in the `(store)` layout |
| Spreadsheets | `exceljs` (approved 2026-11-21, session 8.7) | Server only, behind `lib/spreadsheet.ts` (`readFirstSheet`, `writeSheet`) — never imported by client code. Files go to the browser as base64 from a server action (`components/admin/download-file.ts`) |
| Store notifications | Telegram Bot API (direct fetch) | No library |
| Email | Resend REST API (direct fetch, approved 2026-11-20, session 7.5) | Password-reset emails only (`lib/email.ts`, `lib/reset-password-email.ts`). No SDK |
| AI | Any OpenAI-compatible Chat Completions API by direct fetch (approved 2026-11-22, Gemini in production) | `lib/ai.ts` (`completeChat({ connection, … })` — no DB, no env reads except `aiEnvConnection()`). Config: `/admin/settings/ai` (`features/ai`, row `settings.ai`, cache tag `ai-settings`) overrides the `AI_*` env vars **field by field**; read it with `getAiRuntime()` only. The API key from the panel is sealed with `lib/secret-box.ts` (AES-256-GCM, HKDF from `BETTER_AUTH_SECRET`) and never leaves the server (last 4 chars only). Storefront text from the model goes through `toPlainText` + `findClaimTerms` (`features/catalog/ai-copy.ts`). Plan for the rest: `docs/AI-AGENT.md`. No SDK |
| Hosting | Vercel (fra1) | The code must also run on a plain VPS — don't use any Vercel feature without an equivalent. `vercel.json` pins `regions: ["fra1"]` and the daily image-variants cron (a VPS ignores both). Launch steps: `docs/LAUNCH.md` |
| Cron | `GET /api/cron/expire-orders` and `GET /api/cron/image-variants`, both with `Authorization: Bearer $CRON_SECRET` | `expire-orders`: any scheduler every 15 min (cron-job.org, crontab, or Vercel Cron on a paid plan). `image-variants` (issue #5): once a day, from `vercel.json` (`0 0 * * *` UTC = 03:00–03:59 Istanbul; Hobby allows one run a day and picks the minute) or crontab / cron-job.org on a VPS. Don't rely on Vercel Cron being available |

## Environment variables
- **Only `src/config/env.ts` reads `process.env`** (ESLint `no-restricted-properties`). Exceptions: `db/load-env.ts` and `db/scripts/target-test.ts`, which pick the DB target before `@/db` is imported. `drizzle.config.ts` (outside `src/`, drizzle-kit only) also reads `DATABASE_URL` / `DATABASE_URL_TEST` directly.
- `serverEnv.X` (server only), `clientEnv.NEXT_PUBLIC_X` (also fine on the server), `scriptEnv` (seed's `ADMIN_*`).
- Validation is lazy **per key** and cached: a script or test only needs the vars it actually reads. `src/instrumentation.ts` validates everything at boot, so a bad deploy fails at startup with every bad var listed.
- Errors name the variable and the reason, never the value.
- `optionalServerEnv(key)` is only for `next.config.ts` (missing → `undefined`, invalid → error).
- New var → add it to the shape in `env.ts` + `.env.example`. Optional `AI_API_KEY` / `AI_BASE_URL` / `AI_MODEL` / `AI_FALLBACK_MODEL` / `AI_REASONING_EFFORT` — fallbacks for the dashboard's AI settings. URLs use `siteUrl` (https, http only for localhost). Optional vars: `TELEGRAM_BOT_TOKEN`, `RESEND_API_KEY` + `EMAIL_FROM` (both or neither; missing → no reset email, a server warning only), `BETTER_AUTH_TRUSTED_ORIGINS` (comma list of `siteUrl`, missing → `[]`), `CSP_ENFORCE` (`true`/`false`, missing → false).

## Database & Neon

| Neon branch | Env var | Used for |
|---|---|---|
| `production` (default) | `DATABASE_URL` | The live store. **Not `main`** — Neon names the default branch `production` |
| `test` (child of production) | `DATABASE_URL_TEST` | Integration tests and experiments |

- Both values live in `.env.local` (git-ignored). Never print full connection strings.
- Logic that touches transactions, row locks or CHECK constraints (orders, inventory, money) is tested **against the `test` branch**, never with DB mocks — mocks hide race conditions.
- `pnpm db:test:reset` resets the `test` branch before integration tests.

## Neon MCP

Configured in `.mcp.json` (project-level, OAuth, pinned to project `cold-poetry-09100746`). We use **Postgres only**: no Neon Auth, Object storage, Functions or AI gateway, even though the `neon-*` skills mention them.

- Neon's default branch is **`production`** (not `main`). Integration tests and experiments go to the **`test`** branch.
- ❌ No `DROP`, `DELETE`, `TRUNCATE`, `ALTER` or migration on **`production`** without asking me first.
- ✅ Read-only queries on `production` are fine. Anything that writes goes to `test` first.
- Don't create, delete or reset branches other than `test` without asking.

## Project skills (`.claude/skills/`)

Load the matching skill **before** starting the task — don't load the ones that don't apply.

| Skill | Load when |
|---|---|
| `rtl-ui` | Writing or reviewing any component, page or layout (storefront or admin) |
| `seo-page` | Creating or changing any public storefront page |
| `db-change` | Any change to `src/db/schema.ts` |
| `admin-action` | Any admin dashboard feature that reads or changes data |
| `client-state` | The cart store/hooks, any react-hook-form form, or UI that shows an `ActionResult` |
| `frontend-design` | **Once**, in roadmap session 5.1, to turn the owner's design (`docs/design/`) into `DESIGN.md`. Afterwards follow `DESIGN.md`, not the skill. `docs/design/reference-iherb.md` is another store's look — inspiration only, never the identity |

## Project structure

Target layout. Under `app/`, entries marked `(planned)` don't exist yet; today the home, the catalog, product, brand, search, legal + owner content pages (`/pages/[slug]`), cart, checkout, order, track and account pages, `/login`, `/register`, `/forgot-password`, `/reset-password`, the admin shell (layout + overview at `/admin`), orders (list + order page + Excel export) products (list + new/edit form + Excel import), categories and brands, inventory, settings, the error pages, sitemap/robots and the cron route exist.

```
src/
├── app/
│   ├── [locale]/                    # Root layout (<html lang dir>), error, not-found, [...rest] → notFound()
│   │   ├── (store)/                 # Storefront. Folders are English; public URLs come from routing.ts
│   │   │   ├── page.tsx             # Home: featured + best sellers + categories
│   │   │   ├── [category]/          # /عناية-بالبشرة  and  /عناية-بالبشرة/سيروم (the slug itself is Arabic)
│   │   │   ├── products/[slug]/     # /منتجات/<slug> — Product page (SSG + ISR)
│   │   │   │                        # Functional pages below: ASCII URLs in every locale (noindex; the order
│   │   │   │                        #   link is shared on WhatsApp/Telegram — encoded Arabic looks suspicious)
│   │   │   ├── cart/                # /cart
│   │   │   ├── checkout/            # /checkout
│   │   │   ├── order/[token]/       # /order/<token> — Confirmation + tracking + receipt upload (no login)
│   │   ├── track/               # /track — find an order by number + phone ("طلباتي" tab)
│   │   │   ├── account/             # /account — Orders and addresses (signed-in users)
│   │   │   └── login/               # /login — target of the /admin redirect in proxy.ts
│   │   └── (admin)/admin/           # Admin dashboard — protected by role = admin
│   │       ├── orders/              # /admin/orders (list, filters in the URL) + /admin/orders/[number]
│   │       ├── products/            # /admin/products (list, filters in the URL) + /new + /[id] (the form)
│   │       ├── categories/          # /admin/categories (tree, arrows, dialogs) — under «المنتجات» in the nav
│   │       ├── brands/              # /admin/brands (list, dialogs; delete only with no products)
│   │       ├── inventory/           # /admin/inventory (summary, restock, expiry batches, movements log; ?variant=&page=)
│   │       ├── settings/            # /admin/settings (one form + unsaved-changes bar; bank accounts and admins apart) + /ai + /shipping
│       └── pages/               # /admin/pages (content pages list, ?status=) + /new + /[id] (Markdown editor)
│   ├── api/
│   │   ├── auth/[...all]/route.ts   # Better Auth (toNextJsHandler) — the only path the rate limit covers
│   │   └── cron/{expire-orders, image-variants}/route.ts
│   ├── global-error.tsx             # Own <html>; text read straight from messages/ar.json
│   ├── globals.css                  # Tailwind v4 + shadcn tokens
│   ├── sitemap.ts                   # buildSitemap() (features/catalog/server/sitemap.ts)
│   └── robots.ts
├── features/<domain>/            # catalog, cart, checkout, orders, payments, inventory, settings, auth
│   ├── server/                      # "server-only" business logic + "use server" actions
│   ├── components/
│   └── schemas.ts                   # Zod, shared by the form and the server
│   # current files:
│   #   orders/server/{create-order ⭐, pricing, transition, expire, actions, notify}.ts
│   #                                    — pricing: loadPricedLines/mergeItems, quoteShipping, OrderError
│   #                                      (shared with priceCart)
│   #   cart/{store, hooks, constants, schemas}.ts — Zustand store (client), CART_MAX_* (pure)
│   #   cart/use-cart-pricing.ts        — priceCartAction on every change (cart + checkout with provinceId)
│   #   cart/server/{price-cart, actions}.ts       — priceCart / priceCartAction (read-only, no lock)
│   #   cart/components/{cart-badge, cart-page, cart-view} — /cart (S-Cart): priceCart on every change,
│   #                                    applyReduced + note, remove confirm + undo toast
│   #   orders/{status, errors}.ts      — ORDER_TRANSITIONS, INITIAL_STATUS, error codes (pure)
│   #   orders/admin.ts                 — admin list: tabs (review = awaiting_payment + submitted), URL filters,
│   #                                    search parsing, status badge tones (pure)
│   #   orders/server/{admin-orders, admin-actions}.ts — listAdminOrders / loadAdminOrder / badge count;
│   #                                    transitionOrderAction, extendPaymentDueAction, reviewReceiptAction
│   #   orders/components/admin-*       — /admin/orders (S: A-Orders/M-Orders), order page (A-Order/M-Order/M-Reject)
│   #   orders/{order-view, carriers}.ts — order page timeline/time left (pure); fixed carrier list +
│   #                                    tracking page URL by carrierName (owner, 2026-11-17)
│   #   orders/server/order-page.ts     — loadOrderPage(token): what /order/[token] shows (no phone/address)
│   #   orders/components/              — /order/[token] (S-Order + OrderStates): copy, countdown, receipt upload,
│   #                                    re-add to cart; /track (S-Track): track-form, last-order-card
│   #   orders/{track, last-order, schemas}.ts — parseOrderNumber, TRACK_LIMIT (pure); last order token in
│   #                                    localStorage; trackOrderSchema
│   #   orders/server/{track, track-actions}.ts — trackOrder (number + phone → token, per-IP limit),
│   #                                    loadLastOrderSummary
│   #   payments/compress-image.ts      — client-side receipt compression (canvas → JPEG ≤ 4MB, EXIF dropped)
│   #   payments/errors.ts              — receipt error codes (pure)
│   #   payments/server/{receipts, receipt-actions}.ts, payments/schemas.ts
│   #   inventory/server/movements.ts   — the only code allowed to modify stock
│   #   inventory/{admin, errors, schemas}.ts — manual movement types + sign rule, URL query (pure);
│   #                                    stockAdjustSchema (signed quantity text + type + note)
│   #   inventory/server/{inventory, actions}.ts — loadInventoryPage, countLowStock (nav badge),
│   #                                    adjustStock (lock → ≥ reserved → applyStockMovement), setBatchDepleted
│   #   inventory/components/admin-inventory-{page,actions} — A-Inventory: cards, tables/cards, dialogs
│   #   settings/server/settings.ts     — getSettings, getStoreProfile (cached), getCurrentRate, DEFAULT_SETTINGS
│   #   settings/server/{store-profile, actions}.ts, settings/{schemas, errors}.ts
│   #   content/{pages, schemas, errors}.ts — LEGAL_DOCS/LEGAL_PATHNAMES/CONSENT_DOCS, contentPagePath/Href,
│   #                                    parseLegalDoc, pageFormSchema (draft/publish) (pure)
│   #   content/server/{pages, write, actions, page-data}.ts — cached published reads, admin reads; savePage /
│   #                                    setPageStatus / discardDraft / deletePage → StorefrontEffect; metadata
│   #   content/components/{content-page, markdown-body, admin-pages-list, admin-page-editor}
│   #   shipping/{schemas, errors}.ts, shipping/server/{shipping, actions}.ts, shipping/components/admin-shipping-page
│   #                                    — /admin/settings/shipping: desi tiers (upper bounds, last open), zones with
│   #                                    prices + provinces; saveShipping = one transaction (every province in a zone)
│   #   settings/server/{admin-settings, save-settings, bank-accounts}.ts — loadSettingsPage, saveSettings
│   #                                    (one transaction; rate row only when changed), bank accounts CRUD
│   #   settings/components/admin-{settings-page,bank-accounts,accounts} — A-Settings
│   #   auth/server/guard.ts            — getSession, requireAdmin, requireAdminPage, requireUser,
│   #                                    requireUserPage (the DAL)
│   #   account/server/{account, actions}.ts — addresses CRUD + default, account orders (all scoped by
│   #                                    the session's user id), getCheckoutAccountAction (checkout)
│   #   account/{schemas, errors, address}.ts, account/components/{account-page, address-book, address-form}
│   #   auth/{roles, errors, schemas}.ts — isActiveAdmin, AuthError, signInSchema (pure)
#   auth/components/{login,register,forgot-password,reset-password}-form, auth-shell, keep-next-link,
#                                    sign-out-button — via lib/auth-client (browser → /api/auth/*)
│   #   catalog/server/images.ts        — processProductImage (sharp → WebP → R2 public)
│   #   catalog/image-variants.ts       — variant widths + naming `<key>-<width>.webp` (pure; #6 loader reuses it)
│   #   catalog/image-loader.ts         — next/image loaderFile (#6): src → nearest R2 variant, shouldUseOriginal (pure)
│   #   catalog/server/image-variants.ts — generateVariants(Later), deletePublicImages / deletePublicImageLater
│   #   catalog/server/variant-fill.ts  — the image-variants cron (#5): DB keys → missing variants, time-boxed
│   #   catalog/{admin, schemas}.ts     — admin list tabs/URL filters, form limits, expiry MM/YYYY, slug (pure);
│   #                                    productFormSchema (draft/publish), featured/status schemas
│   #   catalog/server/{admin-products, product-write, admin-actions}.ts — admin list + form reads;
│   #                                    saveProduct (one transaction: product, translation + reindexSearchText,
│   #                                    variants, stock via applyStockMovement, expiry batch, images);
│   #                                    save/upload-image/featured/archive actions + storefront revalidation
│   #   catalog/server/{structure, structure-actions}.ts — categories (2 levels, sortOrder, archive) and brands
│   #                                    (CRUD, reindexSearchText on rename); categoryPaths = pages to revalidate
│   #   catalog/components/admin-{categories,brands}.tsx — dialogs; components/admin/catalog-nav (المنتجات/التصنيفات/الماركات),
│   #                                    components/admin/admin-field (AdminField, TEXTAREA — shared by admin dialogs)
│   #   catalog/import.ts               — Excel import (pure): template columns, parseImportRow, buildImportPlan
│   #   catalog/server/{import, import-actions}.ts — readImportFile, checkImport, runImport (one transaction),
│   #                                    template + error file; /admin/products/import (A-Import)
│   #   orders/server/{export, export-actions}.ts — orders → xlsx with the list's URL filters (max 5000)
│   #   catalog/compress-product-image.ts — client-side downscale before upload (canvas → JPEG ≤ 1600px)
│   #   catalog/components/admin-*      — /admin/products (S: A-Products/M-Products), form (M-Add/M-AddFilled/M-AddErrors)
│   #   catalog/{constants, errors}.ts  — PRODUCT_IMAGE_MAX_BYTES (4MB), ImageError (pure)
│   #   catalog/server/queries.ts       — getCategoryTree, findCategory, listProducts, getBrand (cached: tags.catalog)
│   #   catalog/server/search.ts        — searchProducts (/search, pg_trgm), reindexSearchText
│   #   catalog/server/catalog-pages.ts — data + metadata for /منتجات, /[category], /[category]/[subcategory]
│   #   catalog/{listing, slugs, search}.ts — applyListing, RESERVED_SLUGS, buildSearchText/parseSearchQuery (pure)
│   #   catalog/components/{product-card, product-listing, catalog-page, home-page}.tsx
│   #   catalog/home.ts, catalog/server/home-page.ts — home banner view + store JSON-LD (pure), loadHomePage
│   #   overview/overview.ts           — /admin overview (pure): ranges, Istanbul-day periods, deltas, niceMax
│   #   overview/server/overview.ts    — loadOverview(range, now): KPIs, daily sales, statuses, top, needs action,
│   #                                    rate, admin activity (one round of parallel reads, no cache)
│   #   overview/components/{admin-overview-page, sales-chart} — A-Overview / M-Home (CSS bars + table view)
│   #   checkout/{schemas, shipping}.ts — shipping is pure (not server/)
│   #   checkout/server/checkout-page.ts — getCheckoutOptions: provinces + districts, enabled payment methods
│   #   checkout/components/{checkout-page, checkout-form, consent-text}.tsx — /checkout (S-Checkout/Errors/Alert)
├── components/{ui,layout,states,seo,admin,promo} # ui = shadcn (adapted to DESIGN.md); layout = store shell (incl. buy-bar);
│                                    #   promo = <PromoBanner> (home + settings preview, container queries);
│                                    #   admin = dashboard shell (sidebar / bottom tabs, AdminPageHeader); states = banner,
│                                    #   empty state, toast; seo = <JsonLd>; price = <CurrencyOnly>, <CurrencyScript>, useDisplayCurrency;
│                                    #   security = useTurnstile (explicit render, no library)
│                                    #   store-image.tsx = <StoreImage> (every image; R2 variant loader + fallback, #6)
├── lib/                             # Infrastructure with side effects: auth, auth-client, storage, telegram, turnstile
├── utils/                           # Pure functions (server + client): money, format, arabic, truncate, query-string,
│                                    #   action-result, app-error, file-type, whatsapp, cn, safe-redirect
├── config/                      # env.ts (Zod-validated env), site, constants, cache-tags, images (IMAGE_DEVICE_SIZES), csp (security headers)
├── i18n/                            # routing (locales + pathnames), navigation (Link, redirect, getPathname…),
│                                    #   request (messages, timeZone, now), locale (initLocale), zod (Zod Arabic locale),
│                                    #   revalidate (revalidateLocalePath, revalidateAllPages)
├── proxy.ts                         # Next 16 "middleware": next-intl + /admin → /login without a session cookie
├── db/
│   ├── schema.ts                    # Single source of truth for data
│   ├── index.ts                     # Connection (neon-serverless Pool)
│   ├── seed/                        # Provinces, districts, default settings
│   └── scripts/
├── instrumentation.ts               # validates every env var at boot
├── scripts/                         # r2-smoke
└── test/                            # fixtures, server-only stub
messages/ar.json                     # UI text: errors.<CODE>, validation.*, then one key group per page/feature
content/legal/ar/*.md                # Seed source only: the legal pages' first published text (now in `content_pages`)
```

### Layering rules
Enforced by `no-restricted-imports` in `eslint.config.mjs` — keep both in sync.
- `app/` is routing only (page/layout/loading/error + API routes) — no `@/db` or `drizzle-orm`.
- `@/db` (the connection) is imported only from `features/*/server`, `lib`, `db`, `scripts`, `test` and `*.int.test.ts`. `@/db/schema` (tables, enums, types only) is fine anywhere except `utils/`.
- `utils/` is pure: no imports from `lib`, `@/db/*` (not even `schema`), `features`, `server-only` or `next/*`.
- `lib/` never imports `features/*` (no exceptions) — pass values in as arguments (e.g. `sendTelegram(chatId, …)`).
- `features/<A>/components` never imports `features/<B>/components`; another feature's server logic and schemas are fine.
- A test lives next to its file.

### Actions, errors and formatting
- Every server action returns `ActionResult<T, Codes>` from `@/utils/action-result`: `{ ok: true, data }` or `{ ok: false, code, fieldErrors?, details? }`. Invalid Zod input → `return toActionResult(parsed.error)`; `catch (e)` → `return toActionResult(e)`.
- Known business errors extend `AppError` (`@/utils/app-error`) — `OrderError`, `TransitionError`, `ReceiptError`, `AuthError`, `ImageError`. Their `code` and `details` reach the client, so `details` must never hold secrets. Anything else becomes `UNKNOWN` (logged on the server, nothing leaked).
- Error codes are `as const` arrays in pure files (`features/<domain>/errors.ts`, `COMMON_ERROR_CODES`). Every code needs `errors.<CODE>` in `messages/ar.json` — `src/i18n/errors.test.ts` fails otherwise.
- Zod messages are Arabic: every `schemas.ts` starts with `import "@/i18n/zod"`. Custom messages are keys (`invalid_phone`) translated from `validation.*`.
- **Time zone:** every date shown to a user goes through `@/utils/format` (`formatDate`, `formatDateTime`, `formatRelative`, plus `formatTry`/`formatUsdCents`) — `Europe/Istanbul` and Latin digits. Never `toLocaleString` / ad-hoc `Intl`. Date math stays absolute (UTC timestamps).

### Routing and UI rules
- **Links and redirects only from `@/i18n/navigation`** (`Link`, `redirect`, `useRouter`, `usePathname`, `getPathname`) with internal hrefs (`{ pathname: "/products/[slug]", params: { slug } }`) — never a string path for an internal page. ESLint blocks `next/link` and `redirect`/`permanentRedirect`/`useRouter`/`usePathname` from `next/navigation` (`notFound`, `useSearchParams` are fine). Absolute URLs: `NEXT_PUBLIC_SITE_URL + getPathname(...)`.
- New page → add its pathname to `routing.ts`. Localize the URL only for SEO pages (product, category, legal); functional pages stay ASCII.
- Every `page`/`layout`/`generateMetadata` under `[locale]` starts with `await initLocale(params)` (validates the locale → 404, and `setRequestLocale`). Without it next-intl reads `headers()` and the page turns dynamic. `pnpm build` must show public pages as ● (SSG/ISR), not ƒ.
- **No `loading.tsx` at `[locale]` level** (or above an SEO page): it wraps the page in Suspense, the response starts streaming with 200, and `notFound()` then returns a soft 404 (200). Use `<Suspense>` around slow parts of a page instead, or `loading.tsx` deep inside segments that never call `notFound()` (e.g. admin). A `loading.tsx` with no `params` must be a client component (otherwise next-intl reads `headers()`).
- A missing or archived product/category → `notFound()` (real 404). An out-of-stock product → 200 with `availability: OutOfStock`.
- Next 16.4: on `notFound()` the server returns a 404 status + `noindex` with a minimal HTML shell (`<html id="__next_error__">`), and the client renders `[locale]/not-found.tsx` from the RSC payload. That's the framework's behavior, not a bug in our setup.
- Heavy admin components (image editor, charts) → `next/dynamic` with `ssr: false`. Spreadsheets are read and written on the server only (`lib/spreadsheet.ts`).
- `error.tsx`/`global-error.tsx` never show `error.message` or the `digest` — a title and a retry button only.
- **Sign-in** goes from the browser through `authClient` (`lib/auth-client.ts`) to `/api/auth/*` — never a server action calling `auth.api.signInEmail` (that skips the rate limit). After sign-in, `?next=` passes through `safeNextPath()` (`@/utils/safe-redirect`: internal paths only, no `//`, backslash, control chars or `/api`), then a full page load. `/login` reads `next` from `location` at submit, so the page stays ●.
- **Customer account** (session 7.5): sign-up, password reset and sign-in all go through `authClient` → `/api/auth/*` (rate limits in `lib/auth.ts`: sign-in/sign-up 5, `request-password-reset` 3, `reset-password` 5 per 10 min per IP). Reset email via Resend, sent with `after()` so the response time doesn't reveal whether the email exists; the link (60 min) → `/api/auth/reset-password/<token>` → `/reset-password?token=`; a reset revokes every session. `user.phone` is `input: false` (never written by sign-up/update-user). `/account` is ƒ (`requireUserPage` → `/login?next=/account`); every account query/action takes the user id from the session (`requireUser`), never from input. Max 10 addresses (`MAX_ADDRESSES`; checkout's "save to account" silently skips at the limit), exactly one default. Checkout (●) loads the account with `getCheckoutAccountAction` after mount and preselects the default address.
- Admin `generateMetadata` runs apart from the layout, so the admin layout's `generateMetadata` calls `requireAdminPage()` too — otherwise a customer's 404 carries the admin page's title.
- `proxy.ts` is UX, **not security**: it only checks that a session cookie exists. Every admin page and action checks the role on the server: `requireAdminPage()` in `app/[locale]/(admin)/admin/layout.tsx` (no session → `/login`, otherwise not an active admin → `notFound()`), and `requireAdmin()` as the first line inside the action's `try` (`AuthError` `UNAUTHORIZED`/`FORBIDDEN` → `ActionResult`). "Active admin" = `role = admin` **and** not `banned`.
- `<body suppressHydrationWarning>` in `[locale]/layout.tsx` only (browser extensions add attributes to it) — never on `<html>` or anything else.

### Caching
- No `cacheComponents` / `"use cache"` for now: public pages are ISR (`generateStaticParams` + `revalidate`).
- Shared data is read through `unstable_cache(fn, [key], { tags: [tags.X] })` with tag names from `@/config/cache-tags` only (e.g. `getStoreProfile()` → `tags.settings`). An ISR page that calls it inherits the tag.
- Invalidate inside a server action with `updateTag(tags.X)` (read-your-writes); anywhere else (route handlers, cron) with `revalidateTag(tags.X, "max")`. One exception: stock changes from orders call `refreshCatalogStock()` (`features/catalog/server/stock-refresh.ts`, `revalidateTag(catalog, "max")` even in actions) — create, cancel/expire, return to stock (`changesAvailability` in `orders/status.ts`); shipping doesn't change availability.
- Specific pages (product, category, order): **`revalidateLocalePath("/products/<slug>")` from `@/i18n/revalidate`, never `revalidatePath` directly** (ESLint blocks it). `proxy.ts` rewrites the public URL to the internal path with the locale (`/منتجات/x` → `/ar/products/x`) and Next caches the page under that internal path, so `revalidatePath` with the public URL — or without the locale — silently matches nothing. Pass the internal path (folder names, real values, no `[locale]`/route groups). Everything at once (new exchange rate): `revalidateAllPages()`.

### Store profile and content pages
- `settings.store_profile` (`StoreProfile` type in `schema.ts`, JSONB — no migration): name, phone/whatsapp (E.164), email, address, hours, social links (https only), footer text, logo key. Only the name is required (empty strings until the owner's real values arrive; the footer hides empty ones). Read with `getStoreProfile()`, written from `/admin/settings`. `store_profile.whatsapp` is the store's WhatsApp everywhere (product page, order page, WhatsApp orders) — the old `store_whatsapp` key was merged into it (session 8.5; the first save deletes the old row).
- `settings.home_banner` (`HomeBanner` type, JSONB): the home promo banner (`enabled`, localized texts, `target` by **id** — all / category / product, resolved to a link in `loadHomePage`; a hidden target → banner without a button). Edited in `/admin/settings`; title and button text are required only while `enabled`. Look (owner, 2026-11-20): `theme` (brand/buy/sale/dark — store tokens only), `align`, `size`, `button`, an image (`imageKey` = `banners/<uuid>.webp` from `uploadBannerImageAction` only, `imageLayout` background/side; a replaced or removed image is deleted from R2 after the save) and a schedule (`startsAt`/`endsAt` ISO, entered in Istanbul time — `features/settings/banner-schedule.ts`). Missing fields (old row) = defaults. The schedule is checked when the ISR home page regenerates (`revalidate = 600`), so it switches within ~10 minutes. `<PromoBanner>` (`components/promo`) renders both the home banner and the live preview in settings; its sizes use container queries (`@xl`), so the phone/wide preview frames match the real page.
- **Content pages** (session 10.1, `features/content`): table `content_pages` (`slug` + `locale` unique, Markdown `title`/`body` = the published version, `draftTitle`/`draftBody` = saved edits not yet published, status `draft | published | disabled`, `isLegal`, `updatedBy`). No revision history (owner, 2026-11-22). Admin: `/admin/pages` (a «الصفحات» tab in `SettingsNav`; list with `?status=` tabs) and the editor `/admin/pages/new` · `/admin/pages/[id]` (title, slug, Markdown + live preview with the storefront renderer).
  - «حفظ كمسودة» on a published/disabled page writes `draft*` only — the store doesn't change; on a never-published page it writes `title`/`body`. «نشر» copies the form to `title`/`body`, clears the draft, sets `published`. «إيقاف» → `disabled` (real 404, out of the footer and sitemap); re-enable publishes the saved version. Delete (permanent) for owner pages only.
  - **System pages** (`isLegal`, the four `LEGAL_DOCS`): fixed localized routes (`LEGAL_PATHNAMES`: `/privacy`, `/returns`, `/distance-sales`, `/kvkk`), slug never changes, never deleted (`PAGE_SYSTEM`). `CONSENT_DOCS` (`distance-sales`, `kvkk` — checkout `<ConsentText>`) can't be disabled (`PAGE_CONSENT_REQUIRED`).
  - **Owner pages**: `/صفحات/<slug>` (`/pages/[slug]`, `tr` `/sayfalar/`; owner, 2026-11-22) — a prefix, so no collision with category slugs (`صفحات` is reserved for categories automatically). Slug from the title when empty (`slugifyArabic`), unique per locale (`PAGE_SLUG_TAKEN`), applies immediately.
  - Storefront: all five routes are ● ISR (`revalidate = 3600`) reading `getPublishedPage()` / `listPublishedPages()` (`unstable_cache`, tag `tags.contentPages`; a locale without its own row falls back to `ar`). Title = the `title` field; meta description = the body's first paragraph (`parseLegalDoc(...).summary`). The footer shows the published legal pages (short labels from `site.footer`) then owner pages by title; the sitemap lists published pages with `lastModified`.
  - Writes return a `StorefrontEffect`: draft → nothing; body-only republish → `updateTag(contentPages)` + `revalidateLocalePath(contentPagePath(page))`; first publish, disable, re-enable, title/slug change of a live page, delete → `updateTag` + `revalidateAllPages()` (footer on every page). A dashboard edit shows on the live page on the next request — no redeploy.
  - Seed: `seedContentPages` (in `pnpm db:seed`, or alone with `pnpm db:seed:pages` — no `ADMIN_*` needed) adds missing legal rows only: published = `content/legal/ar/<slug>.md` (keeps the `<!-- placeholder` mark), draft = `docs/legal-drafts/ar/<slug>.md` (comments stripped). `pnpm launch:ready` fails on a legal page that is missing, not published, placeholder or with unfilled `[[ ]]`, and warns on an unpublished draft.

### Overview (`/admin`, session 8.6)
- ƒ, `?range=today|week|month`. Figures are orders **created** in the period, Istanbul days (fixed +03:00, like the banner schedule). Sales = `totalTry` of orders not `cancelled`/`returned`; paid = `paymentStatus = verified` or `delivered`. The previous period is the same length right before, up to the same hour (today until now vs yesterday until now − 24h).
- The daily chart and best sellers always cover the last 7 days; status counts follow the range (every status, cancelled too). «يحتاج إجراء» is current state: review, reservations due within `DUE_SOON_MS`, new, processing, low stock (`countLowStock`) — each links to the filtered list.
- Activity = admin rows only: `order_status_history.changedBy`, manual `stock_movements`, `exchange_rates.createdBy`.

### Settings page (`/admin/settings`, session 8.5)
- One form (`settingsFormSchema`) → `saveSettingsAction` → `saveSettings`: every settings key upserted with `updatedBy` in one transaction; a new exchange rate is a **new row** only when the value changed. Then `updateTag(settings)` (+ `exchangeRate` when the rate changed) and `revalidateAllPages()` (the footer is on every page).
- Money fields are USD text (`parseUsdCents`) with a live ₺ preview at the typed rate; the free-shipping threshold stays in USD cents (owner, 2026-11-20). Empty threshold = no free shipping; empty reservation hours = no auto-cancel (1–720). At least one payment method; WhatsApp orders need `store_profile.whatsapp`.
- `settings.telegram.events` (`newOrder`, `receipt`, `lowStock`, `dueSoon`; missing = on) gates `notify.ts`. Low stock = an order took a size from above its threshold to at/below it (`inventory/low-stock.ts`, computed in `createOrder` from the locked rows); due soon = the cron (`orders/server/due-soon.ts`) finds reservations whose `paymentDueAt` falls in the 15-minute window 6 h ahead. No «sent» flag — each event fires once by construction. The test message goes to the chat id typed in the form (`TELEGRAM_NOT_CONFIGURED` / `TELEGRAM_FAILED`).
- Bank accounts: several (owner, 2026-11-20), saved immediately (not with the bar). IBAN without spaces, uppercase (TR = 26 chars); IBAN or account number required. Delete is permanent; hide with «يظهر للزبون».
- Admin accounts: last sign-in = newest `session.createdAt` (sign-out deletes sessions → may show unknown). An admin can send **another active admin** a password-reset email (owner, 2026-11-20) — `auth.api.requestPasswordReset`, never setting a password; needs Resend configured.
- The hours inputs use `readOnly`, not `disabled` (react-hook-form drops disabled values and the form stays dirty after save).

### Display currency (₺ / $)
- Display only — payment is always TRY. Logic in `@/utils/currency`. Public pages stay ●: the server renders **both** prices, each wrapped in `<CurrencyOnly currency="TRY|USD">` (`components/price/currency-only.tsx`); `globals.css` shows TRY by default and `<CurrencyScript>` (first thing in the `(store)` layout) adds a `<style>` before first paint when the visitor's choice is USD. Never read the currency on the server.
- Default without a choice: `proxy.ts` stores the visitor's country in a `country` cookie (from `x-vercel-ip-country` / `cf-ipcountry`); Turkey or unknown → TRY, otherwise `settings.currency.defaultOther`. The toggle (`components/layout/currency-toggle.tsx`) writes the `currency` cookie.
- Any new price on the storefront (cart, checkout summary) renders both currencies with `<CurrencyOnly>`.

### Product images
- `processProductImage(bytes, productId)`: magic bytes (JPEG/PNG/WebP; PDF rejected), max 4 MB (`PRODUCT_IMAGE_MAX_BYTES` — Vercel's body limit), `.rotate()` by EXIF, fit inside 1600×1600 without enlarging, WebP q80, **no metadata** (EXIF/GPS stripped) → `products/<productId>/<uuid>.webp` on the public bucket → `{ storageKey, width, height }` for `product_images`.
- **Variants (issue #4):** after the original is stored, `processPublicImage` queues `generateVariantsLater(key, webp)` (`after()` — only from a request, i.e. a server action; a script must call `generateVariants` directly). Widths (`VARIANT_WIDTHS` in `features/catalog/image-variants.ts`): products and categories 480/960, banners 960/1600, **brand logos none**. Name: `<key without .webp>-<width>.webp` next to the original (`products/42/ab.webp` → `products/42/ab-480.webp`). WebP q80 effort 6 (`VARIANT_QUALITY`/`VARIANT_EFFORT`), keep aspect, resize by width. A width not smaller than the original (small photos, every banner's 1600) stores the original's bytes under that name (owner, 2026-12-16), so every image always has all its variants. Variants never fail an upload: one put retry, then `console.error("image variants failed", …)`; the cron (#5) fills gaps.
- **Variant cron (issue #5):** `GET /api/cron/image-variants` (`fillMissingVariants` in `features/catalog/server/variant-fill.ts`). Originals come from the **DB only** (SELECT: `product_images.storage_key`, `categories.image_key`, `settings.home_banner.imageKey`; owner, 2026-12-16) — orphan files and preview uploads in the shared bucket are never touched. The bucket is listed once per prefix (`storage.list`) only to see which variants exist; only missing widths are written (`generateVariants(…, { widths })`), originals are only read. Order: banners, categories, products. Stops taking new images after 240 s (`VARIANT_FILL_BUDGET_MS`, 2 at a time, `maxDuration` 300) and returns `remaining: true`. No cursor and no lock: every run recomputes what is missing, so a skipped, cut or doubled run is harmless. `?dryRun=1` counts without writing. **Backfill:** Vercel → project → Cron Jobs → Run, repeat until `remaining: false`. A failing key is logged and counted (`failed`), a DB key with no original on R2 is `missingOriginal`; the run goes on. `500` only when it can't start (DB or bucket listing). Every delete path (`deleteProductImages`, category image, banner) removes the original **and** its variants (`deletePublicImages`). No DB change: variant keys are derived from `storageKey`/`imageKey`.
- The admin form uploads each photo the moment it is picked (`uploadProductImageAction`), before the product is saved: a new product has no id yet, so its photos go to `products/new/<uuid>.webp`. `saveProduct` only accepts keys of that product or `new` (`isOwnImageKey`). A photo removed in the form is deleted from R2 after the save (`after()`); a photo uploaded to a form that is never saved stays orphaned in `products/new/`.
- **Admin product rules (session 8.2):** draft and publish need the same fields — name, a leaf category (a category with children needs its sub-category), a price per size (the DB requires `category_id` and `price_positive`); publish also needs one photo. The slug comes from the name while the product is a draft and is frozen after the first publish (`uniqueSlug` adds `-2`…). Removing a size sets `isActive = false`. Stock edits in the form send `stockBefore`: a mismatch with the DB → `STOCK_CHANGED`, below reserved → `STOCK_BELOW_RESERVED`. An expiry date (MM/YYYY → last day of the month) records a `stock_batches` row for the stock added in that save (`EXPIRY_NEEDS_STOCK` without added stock). Every product write → `updateTag(tags.catalog)` + `revalidateLocalePath` for the product, its category (and parent), `/products`, `/` and its brand page (`storefrontPaths`).
- **Categories and brands (session 8.3):** two levels, enforced in `saveCategory`: the parent must be top-level (`CATEGORY_THIRD_LEVEL`), a category with children stays top-level, and a category holding products takes no children (`CATEGORY_HAS_PRODUCTS` — products need a leaf). The slug comes from the name when the field is empty (`slugifyArabic`); reserved slugs (`isReservedSlug`) are refused in `categoryFormSchema`, a slug in use → `CATEGORY_SLUG_TAKEN` / `BRAND_SLUG_TAKEN`. Order = `sortOrder` (arrows swap siblings and renumber 10, 20…). Archive = `isActive = false` (the category, its children and their products → 404). A brand is deleted only with no products at all (`BRAND_IN_USE`); renaming it calls `reindexSearchText`. Root categories take an image (`imageKey`, `categories/<uuid>.webp`, home tiles) and brands a logo (`logoKey`, `brands/<uuid>.webp`, brand page header + `og:image`), both through `<ImageUploadField>` (`components/admin/image-upload-field.tsx`); a replaced/removed image (or a deleted brand's logo) is deleted from R2 after the commit. Every write → `updateTag(tags.catalog)` + `revalidateLocalePath` for the old and new paths (`categoryPaths`: the root, its children, `/`, `/products`). No `updatedBy` on these tables (no migration).
- **Excel import (session 8.7, `/admin/products/import`):** one row = one size; **the SKU is the key** (case-insensitive): an SKU in the store updates that size and its product, a new SKU is a new size, so the same file twice creates nothing new. New-SKU rows join a product by name (only products already in the file). Categories (active, Arabic name + sub-category for a parent with children) and brands (`name`/`name_ar`) must exist. New products are **drafts** (publishing needs a photo). Stock and expiry apply to **new sizes only** (`restock` via `applyStockMovement`, note `IMPORT_STOCK_NOTE`, a `stock_batches` row with an expiry); an existing size's stock never changes from a file. Empty brand/description/barcode on an existing product keep the value; empty compare-at price clears it. A bad row drops its whole product (`group_error`). Check (`checkProductImportAction`, writes nothing) → plan + `planHash` + error file (original columns + «المشكلة»); import (`runProductImportAction`) re-reads the file, rebuilds the plan inside the transaction and refuses with `IMPORT_CHANGED` if the hash differs (also on a unique-SKU race). Max 2000 rows / 4 MB, `.xlsx` only. After: `updateTag(catalog)`, plus `revalidateAllPages()` when an existing product changed. Orders export: the button on `/admin/orders` exports the current tab/search/payment filter, one row per order.
- `images.remotePatterns: []` **on purpose**: only the default loader uses them, but Vercel keeps serving `/_next/image` even with a custom loader (402 once the quota is out). With no patterns it rejects every URL (400), so nobody can spend the Image Optimization quota by calling it directly. Don't add patterns back.
- **Image loader (issue #6):** `images.loader: "custom"` + `loaderFile` = `features/catalog/image-loader.ts` (pure, runs on server and client). Every `next/image` maps to the smallest R2 variant whose width ≥ the requested width (`<key>-480.webp`…); wider than every variant → the original (≤ 1600px). Brand logos and any source without variants (relative, `data:`, `blob:`, non-`.webp`) stay as they are. The app never requests `/_next/image`, and with empty `remotePatterns` Vercel refuses it (400), so **nothing uses Vercel Image Optimization** (it replaced the temporary `unoptimized: true` of 2026-12-15). `deviceSizes` = `IMAGE_DEVICE_SIZES` (`config/images.ts`, `[480, 960, 1600]`) and `imageSizes: []`, so every srcset descriptor is a real file; `image-loader.test.ts` fails if they drift from `VARIANT_WIDTHS`. Next feature, not Vercel: works the same on a VPS. Keep the `sizes` prop correct on every image — it picks the variant.
- **`<StoreImage>` (`components/store-image.tsx`) is the only way to render an image** (ESLint blocks `next/image` everywhere else; only `store-image.tsx` and the type import in `image-loader.ts` are allowed). Same props as `next/image` with a string `src`. If a variant fails to load (not generated yet), it switches that one element to the original once (`unoptimized`, no loop); `shouldUseOriginal` holds the rule. All props are serializable, so server components use it too. `<ImageUploadField>` passes `unoptimized` (variants don't exist for a few seconds after an upload). Plain `<img>` stays only for blob previews (`admin-product-photos`) and signed receipt URLs (`admin-order-actions`).
- **Release order:** the cron (#5) must have filled every variant before this loader reaches production, otherwise each missing variant costs one 404 then the original.

### Security
- **Headers** for every path come from `securityHeaders()` in `src/config/csp.ts` (pure), wired in `next.config.ts` `headers()`: CSP, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` (camera/microphone/geolocation off), HSTS `max-age=31536000` (not in `next dev`; no `includeSubDomains`). `next.config.ts` tells dev apart by `phase`, not `NODE_ENV`.
- **CSP is static, no nonce**: a nonce is per-request, so it would turn every page ƒ and break ISR. Hence `script-src 'unsafe-inline'` (Next's inline scripts). Allowed outside `'self'`: Turnstile (`challenges.cloudflare.com`: script/frame/connect) the R2 public origin (img), and the private bucket's signed-URL origin `https://<bucket>.<account>.r2.cloudflarestorage.com` (img — receipt preview in the dashboard; `r2PrivateOrigin()`). **Any new external script, frame, image or API host must be added in `csp.ts`.**
- **Rollout:** `Content-Security-Policy-Report-Only` by default; `CSP_ENFORCE=true` switches to `Content-Security-Policy`. **Production enforces since 2026-11-23** (owner approved). Zod must stay `jitless` (`src/i18n/zod.ts`) — its JIT uses `Function()`, blocked without `'unsafe-eval'`. Headers are computed at build time → changing `CSP_ENFORCE` or `R2_PUBLIC_URL` needs a redeploy. Vercel Preview deployments inject the `vercel.live` toolbar → expected Report-Only warnings there.
- **Better Auth rate limit** (`lib/auth.ts`): `storage: "database"` (table `rate_limit`, shared across serverless instances), enabled in every env. `/sign-in/email` and `/sign-up/email`: 5 per 10 min per IP; everything else Better Auth's default (100/10s). It only applies to requests through `auth.handler` (`/api/auth/*`), not `auth.api.*` calls on the server.
- **Client IP** = `x-forwarded-for` with **a single value** (Better Auth ignores a multi-value chain unless `trustedProxies` is set → every request falls into one shared `no-trusted-ip` bucket). Vercel overwrites the header with the real IP. On a VPS, nginx must use `proxy_set_header X-Forwarded-For $remote_addr;` (not `$proxy_add_x_forwarded_for`).
- **After the first deploy:** check the `rate_limit` table and make sure the keys hold real IPs, not `no-trusted-ip`. If a Cloudflare proxy is put in front of Vercel, the IP moves to `cf-connecting-ip`, and `advanced.ipAddress` must be changed.
- Cookies: Better Auth defaults (`HttpOnly`, `SameSite=Lax`), `useSecureCookies` = `BETTER_AUTH_URL` is https (not `NODE_ENV`, so it works on a VPS too). `trustedOrigins` = `BETTER_AUTH_TRUSTED_ORIGINS` (`BETTER_AUTH_URL` is trusted automatically). Covered by `lib/auth.int.test.ts`.

---

## Business rules (non-negotiable)

### Money
- Admin prices are in USD, stored as **cents (integer)**. No floats for any amount, ever.
- Lira (TRY) is **always an integer**. Convert with `usdCentsToTry()` from `@/utils/money` (rounds up).
- Round **per unit**, then multiply by quantity — so the cart price matches the product page price.
- The active exchange rate = the latest row in `exchange_rates`. The order copies it at creation time.
- The order's reference amount is TRY (`totalTry`); `totalUsdCents` is for reporting only.

### Cart
- The browser stores only `{ variantId, quantity }` (max 20 per line, 50 lines — `features/cart/constants.ts`, same limits as `cartItemsSchema` / `checkoutSchema.items`).
- Cart prices come from `priceCartAction` → `loadPricedLines` (`features/orders/server/pricing.ts`) — **the same reading and per-unit rounding as `createOrder`**, without `FOR UPDATE`. Never duplicate pricing logic; change it in `pricing.ts`.
- `priceCart(items, { provinceId })` (checkout) prices shipping with `quoteShipping` — **the same function `createOrder` uses**, so the fee shown is the fee stored; `shipping.unavailable` = no zone/rate for that province.
- `priceCart` also returns per line `slug`, `image`, `maxQuantity` (available, max 20), and a pre-province shipping quote (`quoteCartShipping` in `checkout/shipping.ts`: free / remaining / flat fee, `null` fee = by province at checkout). The remaining TRY = the strip's TRY threshold − TRY subtotal (what the customer sees); the free decision stays in USD like `createOrder`.
- `priceCart` returns TRY and USD per line + subtotals (USD for display only — the order is always TRY), `unavailable` (missing/archived/inactive) and `reduced` (line priced at the available quantity). The UI syncs the store with `applyReduced`.
- Anything that renders cart contents waits for `useCartHydrated()` (no hydration mismatch on static pages).

### Inventory
- **Any change to `stockOnHand` or `stockReserved` goes through `features/inventory/server/movements.ts` only**, and writes a row to `stock_movements` in the same transaction. No `UPDATE product_variants SET stock...` anywhere else.
- Available = `stockOnHand - stockReserved`.
- Lock rows with `SELECT ... FOR UPDATE`, ordered by `variant.id` ascending (avoids deadlocks).

| Event | onHand | reserved | Movement type |
|---|---|---|---|
| Order created | 0 | +qty | `order_reserved` |
| Cancelled before shipping | 0 | −qty | `order_released` |
| → `shipped` | −qty | −qty | `order_shipped` |
| → `returned` | +qty | 0 | `order_returned` |

- `returned` with `restock: false` (opened/unsellable items): the `order_returned` movement is still written, with `onHand` 0.
- **Manual adjustments** (`/admin/inventory`, session 8.4): a signed quantity + a type + a required note (≥ 3 chars), written as a movement with `createdBy` = the admin. Types and signs (`MANUAL_MOVEMENT_TYPES`): `restock` +, `store_sale`/`damaged`/`expired` −, `count_adjustment` ±; order movement types are never manual. On hand after the change < reserved → `STOCK_BELOW_RESERVED` (nothing written). Low stock = available ≤ `lowStockThreshold` ?? `settings.inventory.defaultLowStockThreshold`, active sizes of non-archived products only. Near-expiry batches = not depleted, `expiryDate` within `settings.inventory.expiryWarningDays` (Istanbul day, expired ones included); «خلصت» sets `isDepleted` (display only, stock unchanged). After an adjustment: `updateTag(tags.catalog)` + the product's `storefrontPaths`.
- `products.salesCount` (best sellers) counts **delivered** orders only: +qty on `delivered`, −qty on `delivered → returned`. It is not stock and is updated in `transition.ts`.

### Orders
- Allowed transitions are in `ORDER_TRANSITIONS` (`features/orders/status.ts`, with `INITIAL_STATUS`). Any other transition is rejected server-side.
- Every status change writes a row to `order_status_history` in the same transaction.
- Initial status comes from `INITIAL_STATUS`: bank transfer and WhatsApp → `awaiting_payment`, COD → `new`.
- **Reservation window** comes from `settings.reservation_windows[method]` (hours, default 48, `null` = no auto-cancel). It's computed into `paymentDueAt` at creation. The admin can extend or remove it from the order page.
- The cron cancels `awaiting_payment` orders past `paymentDueAt` and releases the reservation — **except** orders with `paymentStatus = submitted` (receipt uploaded, waiting for admin review).
- `shipped` requires `carrierName` + `trackingNumber` (also enforced by a CHECK constraint). `cancelled` requires a `cancelReason`. Confirming a WhatsApp order (`awaiting_payment → new`) requires the admin to pick `paymentStatus`: `verified` or `collect_on_delivery`; a bank-transfer order becomes `verified` automatically.
- Order statuses change only through `transitionOrder()` / `transitionOrderTx()` (the cron's expiry in `expire.ts` is the one other writer).
- Anti-spam limit in `createOrder` (from the `orders` table, no Redis): 5 orders per phone per hour, 10 per IP per hour → `RATE_LIMITED`. Plus Turnstile in the action.
- **Tracking** (`/track`, session 7.4): order number (`#10482`, `SK-10482` or `10482`) + phone (E.164) → redirect to `/order/<token>`. A wrong number **or** phone → the same `TRACK_NOT_FOUND`, never a hint which. `TRACK_LIMIT` = 10 attempts (all of them) per IP per 15 min → `RATE_LIMITED`, counted in Better Auth's `rate_limit` table under `track:<ip>` keys (atomic upsert; `last_request` = window start there) — no migration, shared across instances. A successful checkout or lookup saves the token as "last order from this device".
- `idempotencyKey` is generated by the browser per checkout attempt — a duplicate submission returns the original order instead of creating a new one.
- Prices and amounts are **never accepted from the client** — the client sends only `variantId + quantity`; the server computes everything.
- **Price-change check** (owner, 2026-11-17): checkout sends `expectedTotalTry` = the TRY total the customer saw. It is a comparison value only: if it differs from the server's `totalTry`, `createOrder` throws `PRICE_CHANGED` (`details: { expectedTotalTry, totalTry }`) inside the transaction (nothing written); the UI shows the new total and resubmits with it when the customer confirms.

### Bank-transfer receipts
- Receipt uploads are capped at 4 MB (Vercel's request body limit is ~4.5 MB). The UI compresses images client-side before upload. Server actions accept bodies up to 5 MB (`experimental.serverActions.bodySizeLimit` in `next.config.ts`; Next's default is 1 MB) — any new upload action relies on it.
- `getReceiptUrl` / `reviewReceipt` re-check that the actor is an active admin (`isActiveAdmin`: role + not banned) even though the action already called `requireAdmin()`.
- File type comes from magic bytes only (JPEG/PNG/WebP/PDF), never the filename or browser MIME. Stored as `receipts/<orderId>/<uuid>.<ext>`.
- One pending receipt per order: uploading while `paymentStatus = submitted` is rejected. Max 5 uploads per order per hour.
- Reject needs a reason; the order stays `awaiting_payment` with `paymentStatus = rejected`, and `paymentDueAt` becomes at least now + 24h (`null` stays `null`).

### Phone and address
- Phone in E.164 via `libphonenumber-js`, `+90` by default.
- Address: `provinceId` and `districtId` from the lists (seed); the rest is free text.
- Province dropdown shows both names: «nameAr — name» (e.g. إسطنبول — İstanbul).

### Compliance
- Mandatory checkbox: distance sales contract + preliminary information form + KVKK → `termsAcceptedAt`, `kvkkAcceptedAt`.
- No therapeutic/medical claims in UI copy.

---

## SEO
Details in the `seo-page` skill. In short:
- Product and category pages: `generateStaticParams` + ISR (`revalidate`), regenerated on admin edits (`revalidateLocalePath` — see **Caching**).
- `generateMetadata` on every page: title/description from translations, or an automatic fallback.
- JSON-LD: `Product`, `BreadcrumbList`, `Organization`, `LocalBusiness`.
- Arabic URLs: slugs are generated by `utils/arabic.ts`. Filter pages set `canonical` to the base page.
- Brand pages: `/ماركات/<slug>` (`tr`: `/markalar/<slug>`) — localized prefix, one Latin slug for all locales; ● with a canonical; a brand with no visible products is 200 + `noindex` and stays out of the sitemap. Missing brand → 404.
- Search: `/search?q=` (ASCII, ƒ, `noindex`). Matches `product_translations.search_text` = `buildSearchText()` (normalized product name + brand `name` + `name_ar`). **Any write that changes a product name, its brand, or a brand's `name`/`name_ar` calls `reindexSearchText(tx, …)` in the same transaction** (admin/import sessions).
- `next/image` for all images, with correct `sizes`.

## Commands

```bash
pnpm dev
pnpm db:generate     # drizzle-kit generate
pnpm db:migrate      # drizzle-kit migrate (production — ask first)
pnpm db:seed
pnpm db:test:reset   # reset the Neon test branch: migrations + seed
pnpm typecheck
pnpm lint            # eslint . (lint:fix to autofix)
pnpm format          # prettier --write . (format:check in read-only mode)
pnpm test            # vitest — money, inventory and transition logic must have tests
pnpm test:unit       # *.test.ts only (no DB)
pnpm test:int        # *.int.test.ts against the Neon test branch
pnpm r2:smoke        # real R2 round trip (put → signed/public GET → delete) — not part of pnpm test
pnpm launch:ready    # launch readiness: production DB (read-only transaction) + legal texts (DB_TARGET=test for test)
pnpm launch:site <url> # live site: headers, robots/sitemap, tr/en off, 404s, /admin + cron protection
```

## Working style
- One task per session. Read only the files related to the task.
- Commit at the end of every successful session (never commit `.env*.local`).
- If a session runs long before the task is done: write the current state to `PROGRESS.md`, so the next session can resume from it.
- Changed `schema.ts`? Follow the `db-change` skill; never edit an old migration.
- Money and inventory logic: write the test first.
- Tests: `*.test.ts` = unit (no DB, `pnpm test:unit`); `*.int.test.ts` = integration against the Neon `test` branch (`pnpm test:int`, files run serially, fail without `DATABASE_URL_TEST`). `pnpm test` runs both.
- The pre-commit hook runs lint-staged only (`eslint --fix` + `prettier --write` on staged files) — never tests or typecheck.
- During development run `pnpm test:unit` plus only the integration file you touched (`pnpm vitest run --project int <file>`) — the local connection to Neon is slow. Commit when that is green locally; the full suite must be green in CI.
- No auto mode for anything that touches production or git history.
- CI (`.github/workflows/ci.yml`) runs on every push to `main` except docs-only pushes (`paths-ignore: docs/**`; `CLAUDE.md` and `.claude/**` still trigger it): typecheck → lint → test:unit → db:test:reset → build (`DATABASE_URL` = the `test` branch: the `(store)` layout reads settings and the exchange rate while prerendering) → test:int. Needs the GitHub secret `DATABASE_URL_TEST` (the Neon `test` branch). A new push cancels the running one — both would share the `test` branch. Don't run `pnpm test:int` locally while CI is running for the same reason.
- Integration tests import `@/db` directly — `src/db/test-setup.int.ts` points it at the `test` branch and closes the pool; never set `DB_TARGET` inside a test file.
- Library docs: use `llms.txt` (better-auth.com, neon.com, orm.drizzle.team) instead of browsing the docs. Next 16 ships its docs at `node_modules/next/dist/docs/` — read them before using an API you're unsure about (`agentRules: false` stops `next dev` from writing `AGENTS.md`).
- UI text goes through `next-intl` (`messages/ar.json`) — no hardcoded Arabic text in components.