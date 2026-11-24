# Roadmap — remaining phases

**One session per row.** Start a new Claude Code session with: «نفّذ الجلسة X من `docs/ROADMAP.md`».
The session reads `CLAUDE.md`, then `docs/PROJECT-BRIEF.md`, this file and `docs/design/README.md`, and opens its reference screens from `docs/design/canvas/`.

- Order approved by the owner (2026-11-17): design system → sign-in → storefront (6–7) → dashboard (8) → launch.
- Every session ends the same way: `pnpm typecheck`, `pnpm lint`, `pnpm test:unit`, `pnpm build` clean (plus the integration file it touched) → commit → push → CI green → add ✅ after the session number here.
- "Screens" names artboards of the design (`S-Cart` = `Main.dc.html` with `start="cart"`; see `docs/design/README.md`). "Derived" = no artboard; build it in the same visual language.
- "Ask first" items are open questions for the owner, not assumptions. Ask at the start of the session.

## Phase 5 — design system and access

### 5.1 Design system and store shell ✅
- **Goal:** the store's visual identity in code, and the frame every storefront page sits in.
- **Screens:** `Main` (header, shipping strip, bottom tabs), `States`.
- **Touches:** `DESIGN.md` (new, written from the canvas: tokens, type scale, spacing, components, states, motion, desktop rules), tokens in `globals.css`, IBM Plex Sans Arabic through `next/font` (`--font-arabic`), first shadcn components (button, input, select, checkbox, dialog, alert dialog, sheet, skeleton, badge), `components/layout` (free-shipping strip, header with the cart badge, bottom tab bar, footer from `getStoreProfile()`), shared state components (banner, empty state, toast).
- **Skills:** `frontend-design` (this once), `rtl-ui`.
- **Manual:** the owner reviews `DESIGN.md` and the shell in the browser; logo file if there is one.
- **Ask first:** approval of `sonner` for toasts; how the storefront should look on desktop (not designed).
- **Done when:** `DESIGN.md` approved; the shell matches the canvas at 390px in RTL and survives a temporary LTR check; public pages are still ●; no physical-direction classes; fonts are self-hosted (no CSP change needed).

### 5.2 Sign-in ✅
- **Goal:** browser login works; the Better Auth rate limit becomes active.
- **Screens:** derived.
- **Touches:** `app/api/auth/[...all]/route.ts`, the `/login` form, sign-out, validation of `?next=` against open redirects, `features/auth/components`.
- **Skills:** `rtl-ui`, `client-state`.
- **Manual:** none.
- **Done when:** an admin signs in and reaches `/admin`; a customer account gets 404 on `/admin`; the 6th wrong password in 10 minutes returns 429; `?next=https://evil.example` is ignored.

## Phase 6 — catalog storefront

### 6.1 Product list and category page ✅
- **Goal:** browse products by category.
- **Screens:** `S-List`, `S-Skeleton`, `S-NoResults`.
- **Touches:** `features/catalog/server` (queries), the product card, the `[category]` page, category chips, sort (newest, price up, price down), "in stock only", result count, skeleton, no-results state, pagination, `RESERVED_SLUGS` and its test.
- **Skills:** `seo-page`, `rtl-ui`.
- **Manual:** none.
- **Ask first:** `nuqs` or manual `searchParams`. → `nuqs` (owner, 2026-11-17).
- **Done when:** the page is ● in `pnpm build`; a missing or inactive category returns a real 404; filter URLs carry a canonical to the base page; `revalidateLocalePath` is proven to refresh a page with an Arabic slug under `next start` (record the result in `src/i18n/revalidate.ts`).

### 6.2 Product page ✅
- **Goal:** the page that sells and ranks.
- **Screens:** `S-Product`, `S-OutOfStock`, `S-Toast`.
- **Touches:** `products/[slug]`, breadcrumb, gallery with thumbnails, variant picker with per-variant price, quantity stepper with the max-quantity note, low-stock line, out-of-stock state with "ask on WhatsApp", shipping and payment notes, key-info table, accordion (description, how to use, ingredients, warnings), related products, share, sticky add-to-cart bar with the line total, "added" toast with "view cart", both prices (TRY and USD) in the HTML, `components/seo/JsonLd`.
- **Schema:** nullable `usage` and `ingredients` on `product_translations` (`db-change` skill: `test` first, production only after the owner approves).
- **Skills:** `seo-page`, `rtl-ui`, `client-state`, `db-change`.
- **Manual:** approve the production migration.
- **Done when:** `Product` JSON-LD validates; an archived product returns 404 and an out-of-stock one returns 200 with `OutOfStock`; the price equals the cart price at the same rate; no medical claims in the copy; the page is ●.

### 6.3 Home, sitemap and currency switch ✅
- **Goal:** the entry page and what search engines need.
- **Screens:** `Main` (`start="home"`).
- **Touches:** search box, promo banner, category tiles, featured products, trust strip, `sitemap.ts`, `robots.ts`, `Organization` / `LocalBusiness` JSON-LD, the ₺ / $ toggle (cookie + country default in `proxy.ts`).
- **Skills:** `seo-page`, `rtl-ui`.
- **Manual:** none.
- **Ask first:** the promo banner source (proposed: a `home_banner` settings key). → `home_banner` settings key (owner, 2026-11-17).
- **Done when:** the sitemap lists every active product, category and static page; switching currency does not turn any page ƒ; the UI states that payment is in TRY.

### 6.4 Search and brand pages ✅
- **Goal:** find a product by name or brand.
- **Screens:** `S-List` (reused).
- **Touches:** `pg_trgm` search over `search_text`, results page, brand page, new routes in `routing.ts`, `WebSite` + `SearchAction` JSON-LD, a nullable `name_ar` on `brands`.
- **Skills:** `seo-page`, `rtl-ui`, `db-change`.
- **Manual:** approve the production migration.
- **Decided (owner, 2026-11-17):**
  - Search: **`/search?q=…` in ASCII** in every locale — a functional `noindex` page, like `/cart` and `/track`.
  - Brands: **localized prefix, Latin slug** — `/ماركات/[slug]` (`tr`: `/markalar/[slug]`), e.g. `/ماركات/la-roche-posay`. `brands.slug` stays one slug for all locales, from the name printed on the pack (`slugifyArabic` handles Latin).
  - Add **`brands.name_ar`** (nullable, `db-change` skill: `test` first, production after approval): shown in the brand page title next to the Latin name and included in `search_text`, so "لاروش بوزيه" finds the brand's products.
  - Decide once: changing these URLs after Google indexes them needs redirects.
- **Note from 6.3:** the home search box (`HomeSearch` in `home-page.tsx`) submits `?q=` to `/منتجات` for now — point it at the results page.
- **Done when:** "مرطب للبشره" finds "مُرطِّب للبشرة"; a brand's Arabic name finds its products; the results page is `noindex`; the brand page is ● with a canonical; `search` and `ماركات` / `markalar` are in `RESERVED_SLUGS` (automatic from `routing.ts`).

### 6.5 Legal pages ✅
- **Goal:** the four legal pages, statically generated.
- **Screens:** derived.
- **Touches:** `/privacy`, `/returns`, `/distance-sales`, `/kvkk`, Markdown rendering, narrowing `outputFileTracingIncludes`.
- **Skills:** `seo-page`, `rtl-ui`.
- **Manual:** the owner supplies the real texts (placeholders stay until then).
- **Ask first:** approval of a Markdown library.
- **Note from 6.3:** add the four pages to `features/catalog/server/sitemap.ts`.
- **Done when:** the four pages are ●; the footer links to them; the checkout consent links to the right ones.

## Phase 7 — buying

### 7.1 Cart ✅
- **Goal:** a cart priced by the server.
- **Screens:** `S-Cart`, `S-Confirm`, `S-EmptyCart`.
- **Touches:** `/cart` with `priceCartAction` (prices in both currencies with `<CurrencyOnly>`, see CLAUDE.md "Display currency"), free-shipping progress, line stepper and remove with the confirmation modal, "we updated your cart" note for `reduced` / `unavailable`, totals with the alternate currency, empty state.
- **Skills:** `rtl-ui`, `client-state`.
- **Manual:** none.
- **Done when:** nothing renders before `useCartHydrated()`; a reduced or unavailable line updates the store and tells the customer; the checkout button stays reachable at 375px.

### 7.2 Checkout ✅
- **Goal:** create a real order from the browser.
- **Screens:** `S-Checkout`, `S-Errors`, `S-Alert`.
- **Touches:** the form (react-hook-form + `checkoutSchema`) in three steps — contact, address, payment; **address uses the three required fields** (neighbourhood, street, building number), not the single field in the canvas; province and district lists («nameAr — name»); Turnstile; a shipping quote that reuses the logic in `createOrder` (extract, do not copy); consent checkbox with links; error summary with "show the first"; alert dialogs for stock, price and network failures; the idempotency key.
- **Skills:** `rtl-ui`, `client-state`.
- **Manual:** none (Cloudflare test keys locally).
- **Ask first:** whether to detect a price change between cart and order (needs a comparison value from the browser, used as a check only).
- **Done when:** an order is created for each enabled payment method; the shipping shown equals the shipping stored; a double submit returns the same order; `OUT_OF_STOCK` syncs the cart and shows the alert.

### 7.3 Order page ✅
- **Goal:** confirmation, payment instructions and receipt upload without a login.
- **Screens:** `S-Order`, `OrderStates` (all four columns).
- **Touches:** `/order/[token]`, copy-link, status timeline, reservation notice with the time left, bank details from `bank_accounts` with copy buttons, receipt upload with client-side compression, WhatsApp hand-off, and the four states: receipt under review (**no "replace" button**), receipt rejected (admin's reason + new deadline + upload again), reservation expired (re-add the items to the cart), shipped (carrier, tracking number, copy).
- **Skills:** `rtl-ui`, `client-state`.
- **Manual:** none.
- **Ask first:** the carrier tracking link (proposed: a fixed carrier list with URL templates).
- **Done when:** a phone photo over 4 MB is compressed and uploaded; a second upload while one is under review is refused with the Arabic message; re-adding an expired order prices the cart at today's prices; the page is `noindex`.

### 7.4 Track an order ("طلباتي") ✅
- **Goal:** find an order by its number and phone, as designed.
- **Screens:** `S-Track`.
- **Touches:** a lookup by order number + phone (server, E.164 normalised) that redirects to `/order/<token>`, an attempt limit per IP, the "last order from this device" card, the route in `routing.ts`, the bottom tab.
- **Skills:** `rtl-ui`, `client-state`.
- **Manual:** none.
- **Ask first:** where "last order from this device" is stored (a small local store outside the cart-only Zustand rule).
- **Done when:** a wrong number or phone gives one generic error (no hint which was wrong); the limit is covered by an integration test; the page is `noindex`.

### 7.5 Customer account ✅
- **Goal:** customers sign up and see their orders and addresses.
- **Screens:** derived.
- **Touches:** sign-up, `/account` (orders, addresses), saved address in checkout.
- **Skills:** `rtl-ui`, `client-state`.
- **Manual:** none.
- **Ask first:** password reset — there is no email provider in the stack. Add one, or reset through the admins. → an email provider: Resend over direct fetch (owner, 2026-11-20).
- **Manual (owner, before launch):** create a Resend account, verify the sending domain, set `RESEND_API_KEY` and `EMAIL_FROM` on the host — until then reset emails are not sent.
- **Done when:** a customer sees only their own orders and addresses; a saved address works at checkout; sign-up is rate-limited.

## Phase 8 — admin dashboard

The dashboard is designed for both desktop and mobile; build each screen for both.

### 8.1 Shell and orders ✅
- **Goal:** run orders day to day.
- **Screens:** `A-Orders`, `A-Order`, `M-Orders`, `M-Order`, `M-Reject`.
- **Touches:** admin layout (sidebar on desktop, bottom tabs on mobile, badges), orders list (status tabs, search, payment filter, 25 per page, cards on mobile), order drawer / page (items, frozen rate, receipt preview with approve and reject + reason, extend the window, ship with carrier and tracking number, cancel with reason, status history), "remind the customer" WhatsApp link, the receipt review action.
- **Skills:** `admin-action`, `rtl-ui`, `client-state`.
- **Manual:** none.
- **Done when:** every transition from the UI writes history with the admin's id; rejecting a receipt requires a reason; the ship button stays disabled without carrier and tracking number; a banned admin is refused.

### 8.2 Products ✅
- **Goal:** create and edit products, comfortably from a phone.
- **Screens:** `A-Products`, `M-Products`, `M-Add`, `M-AddFilled`, `M-AddErrors`.
- **Touches:** list (search, status filter, featured, archive), product form (photos from the camera or gallery with client-side downscale and a main photo, name, category and sub-category, single price or sizes with their own price and stock, compare-at price, description / how to use / ingredients / warnings, low-stock threshold, expiry date, desi, featured), save as draft vs publish with the pre-publish error list, slug generation.
- **Skills:** `admin-action`, `rtl-ui`, `client-state`.
- **Manual:** none.
- **Done when:** a published product appears on the storefront without a redeploy; images land in R2 as WebP with no EXIF; archiving returns 404 on the storefront; initial stock goes through `applyStockMovement`.

### 8.3 Categories and brands ✅
- **Goal:** manage the catalog structure.
- **Screens:** derived.
- **Touches:** category CRUD (2 levels), brand CRUD, ordering, archive.
- **Skills:** `admin-action`, `rtl-ui`.
- **Manual:** none.
- **Done when:** a reserved slug is refused; a third level is refused; editing a category refreshes its page.

### 8.4 Inventory ✅
- **Goal:** keep stock correct.
- **Screens:** `A-Inventory`.
- **Touches:** summary cards (low stock, out of stock, reserved, batches near expiry), needs-restock table (on hand / reserved / available), adjust-stock dialog (signed quantity + reason), expiry batches (admin only), movements log with who and why.
- **Skills:** `admin-action`, `rtl-ui`.
- **Manual:** none.
- **Done when:** every change writes `stock_movements` with the admin and a note; stock never goes below reserved; low stock uses the per-variant threshold or the default.

### 8.5 Settings ✅
- **Goal:** everything the admins tune.
- **Screens:** `A-Settings`.
- **Touches:** store info (`store_profile`, merging `store_whatsapp`), bank details, exchange rate with the live price preview, shipping rates and the free-shipping threshold, payment methods with their reservation hours, Telegram chat id and test message, admin accounts with last sign-in, the unsaved-changes bar.
- **Skills:** `admin-action`, `rtl-ui`, `client-state`.
- **Manual:** the owner enters real store values.
- **Ask first:** threshold in TRY (canvas) or USD cents (code); one bank account or several; whether one admin may reset the other's password.
- **Done when:** a new exchange rate adds a row and refreshes every price; disabling a payment method hides it at checkout; the footer shows the saved profile.

### 8.6 Overview ✅
- **Goal:** the dashboard home.
- **Screens:** `Admin` (`start="overview"`), `M-Home`.
- **Touches:** today's figures vs yesterday, "needs action now" cards linking to filtered lists, daily sales for 7 days (CSS bars with a table view — no chart library), orders by status, best sellers of the week, current exchange rate, recent activity.
- **Skills:** `admin-action`, `rtl-ui`.
- **Manual:** none.
- **Done when:** every figure matches a query result in an integration test; dates are Istanbul days; the page stays fast with 500 products.

### 8.7 Excel import and export ✅
- **Goal:** load the ~500 products from a sheet; export orders.
- **Screens:** `A-Import`.
- **Touches:** upload, file check with ready rows and rows in error (row, product, problem), error file download, import in a transaction, orders export.
- **Skills:** `admin-action`, `rtl-ui`.
- **Manual:** a sample of the owner's sheet.
- **Ask first:** approval of the spreadsheet library (not in the locked stack).
- **Done when:** importing the same file twice creates no duplicates; a bad row is reported and nothing is half-imported; initial stock goes through `applyStockMovement`.

## Phase 9 — launch (in progress)

- **Goal:** the store is live and safe.
- **Runbook:** `docs/LAUNCH.md` (+ Arabic `LAUNCH.ar.md`, owner steps `LAUNCH-STEPS.ar.md`) + `pnpm launch:ready` / `pnpm launch:site`.
- **Live since 2026-11-21** on `https://sam-kozmetik.vercel.app` (Vercel project `sam-kozmetik`, functions in `fra1`, Vercel Authentication on previews only). No custom domain yet — the owner buys it later (DNS on Cloudflare).
- **Done:** Vercel project + env vars (secrets entered by the owner), real Turnstile keys, R2 (`cosmetics-public` with an r2.dev URL, `cosmetics-receipts` private), Telegram bot, cron-job.org every 15 min (200), store profile / bank account / Telegram chat id in `/admin/settings`, `rate_limit` keys hold real IPs, `launch:site` clean except CSP Report-Only. Legal texts drafted in `docs/legal-drafts/ar/` (not published).
- **Left (owner unless noted):** owner items 1–5 are postponed to the very end, after the remaining build work (owner, 2026-11-23).
  1. Review the legal drafts, fill the `[[ ]]` company data, lawyer check (a Turkish version is likely needed) → each draft is already in `/admin/pages` (once 10.1 reaches production): fill the `[[ ]]` there and press «نشر».
  2. Real shipping prices (seed values today; no dashboard screen yet) and the exchange rate; replace the `TEST` bank account and the personal email in the store profile.
  3. Second admin (`pnpm db:seed` with their `ADMIN_*`; quote values that contain `#` in `.env` files).
  4. A real test order per enabled payment method (bank transfer, WhatsApp), then cancel them with a reason.
  5. Domain: buy it → Claude adds it on Vercel (`www` → apex), updates `NEXT_PUBLIC_SITE_URL` / `BETTER_AUTH_URL`, adds it in Resend (`eu-west-1`) and lists the DNS records; the owner adds the records, the domain to the Turnstile widget and the new cron-job.org URL.
  6. Email: production Resend key + `EMAIL_FROM` after the domain is verified; delete the dev key `sam-kozmetik-dev`.
  7. CSP: the `unsafe-eval` report (on `/checkout`, `/track`, `/login` — every page with a form) was Zod 4 probing `Function("")` for its JIT; fixed 2026-11-23 with `z.config({ jitless: true })` in `src/i18n/zod.ts` (also imports the Arabic locale alone — the Zod chunk went 347 → 158 KB). **Enforced since 2026-11-23** (owner approved): `CSP_ENFORCE=true` on Vercel Production + redeploy; no violations on home, list, product, cart, checkout, track, login (+ submit), register, `/admin`. Admin pages checked by the owner the same day (OK). Rollback: `CSP_ENFORCE=false` + redeploy.
- **Done when:** every item under "After deploy" in `docs/PROJECT-BRIEF.md` is ticked; a real test order goes through each payment method; Turkish and English stay off until their translations exist.

## Phase 10 — after launch (owner's list, 2026-11-22)

**Done (2026-11-22):**
- Home search field: no `dir="auto"` (the empty input was read as LTR, the icon sat over the text).
- Admin order page: labelled «واتساب» (opens with the order number and link) and «اتصال» buttons.
- Light mode only: `color-scheme: only light` (meta + CSS) — browsers such as Mi Browser no longer force-darken the store.
- **10.1 content pages ✅**, **10.3 AI writing assistant ✅** and **10.4 AI settings page ✅** — below.

### 10.1 Content pages in the dashboard (legal texts and more) ✅
- **Done (2026-11-22):** table `content_pages` (migration 0006) with a published version + a separate draft per page; `/admin/pages` (tab «الصفحات» under the settings) with a Markdown editor and live preview; the four legal routes and owner pages at `/صفحات/<slug>` read the DB (● ISR, `tags.contentPages`); footer and sitemap from published pages; consent pages can't be disabled, system pages can't be deleted; `launch:ready` checks the DB. Owner decisions: prefix `/صفحات/`, published + draft per page, no revision history. Details in `CLAUDE.md` → «Store profile and content pages».
- **Production:** migration 0006 + `pnpm db:seed:pages` must run **before** the push that deploys this code (the store layout reads `content_pages` while building).
- **Goal:** the owner publishes, edits, drafts, disables and adds content pages (legal texts first) from `/admin` in Markdown — no redeploy for a text change.
- **Start from:** the four drafts in `docs/legal-drafts/ar/` (owner reviewed; `[[ ]]` filled) become the first pages.
- **Touches:**
  - DB: a `content_pages` table — slug (unique), locale, title, Markdown body, status `draft | published | disabled`, `isLegal` (system page), `updatedBy`, timestamps — plus a migration and a seed that imports `content/legal/ar/*.md` (`db-change` skill; production migration only with the owner's approval).
  - Storefront: the four legal routes and new pages read the DB instead of `content/legal/**` (drop the `outputFileTracingIncludes` entry), keep `parseLegalDoc`'s title/summary rules, ● + ISR, `revalidateLocalePath` + a `tags.contentPages` tag on every admin write; footer links and the sitemap come from published pages; disabled/draft → 404 + out of the sitemap.
  - Admin: `/admin/pages` list (status tabs) + editor (title, slug, Markdown with live preview using the storefront renderer, save draft / publish / disable / delete for non-system pages), `admin-action` pattern with `updatedBy`. Reuse `components/admin/admin-section.tsx`; a tab in `components/admin/settings-nav.tsx` («عام / المساعد الذكي») or its own nav item.
  - Guards: `distance-sales` and `kvkk` can't be disabled or deleted while checkout requires consent to them (`<ConsentText>`); a new page's slug must not collide with category slugs, `RESERVED_SLUGS` or routing pathnames.
- **Skills:** `db-change`, `admin-action`, `seo-page`, `rtl-ui`.
- **Ask first:** the URL of a new page — top level `/<slug>` (shares the space with category slugs, so both sides must check collisions) or a prefix such as `/صفحات/<slug>`; whether pages need a revision history.
- **Done when:** editing a legal text in the dashboard shows on the live page within seconds without a redeploy; a disabled page is a real 404 and leaves the sitemap; checkout consent links can't be broken; `pnpm launch:ready` checks pages in the DB instead of files.

### 10.2 UI polish ✅ (owner sign-off on the screenshots pending)
- **Done (2026-11-22):** category image upload in `/admin/categories` (root categories only; `uploadCategoryImageAction` → `categories/<uuid>.webp`, the old image deleted from R2 after the save) and image tiles on the home (square, 4 → 6 columns from `md`, first letter when no image); an intro panel when the home banner is off; «وصل حديثاً» (newest in stock, not already featured, max 8); one section header style with «عرض الكل»; product card hover (image zoom, motion-safe); footer brand column (store name + footer text). Owner answers: every storefront screen is in scope; **light only** (no dark theme).
- **Owner changes (2026-11-22):** sort + «المتوفر فقط» in one icon menu next to the page title (`ui/dropdown-menu`); the 40px shipping strip removed; the currency toggle is one round icon in the header; the home trust strip is one bordered row with dividers.
- **Part 2 (2026-11-22):** product page in two columns from `md` (was `lg`; the gallery was full-width and very tall on tablets), square gallery; sticky columns `top-20` (product, cart, checkout — the old `top-32` assumed the removed strip); purchase notes on the product page match the home trust row. Cart and checkout reviewed at 375/1280 — no change needed.
- **Left:** the owner's sign-off on the before/after screenshots; Lighthouse after deploy.
- **Goal:** the storefront looks considered, not generic — same identity (`DESIGN.md`), better hierarchy, spacing, imagery and details.
- **Touches:** a design review of every storefront screen at 375px and 1280px (`design:design-critique`), then focused fixes: home (hero/banner, category tiles with images — category `imageKey` upload is still missing), product cards and page, empty/loading states, micro-interactions, footer. Admin only where it blocks daily work.
- **Skills:** `rtl-ui`, `seo-page` (public pages stay ●), `frontend-design` only if the owner approves revisiting `DESIGN.md`.
- **Ask first:** which screens feel weakest to the owner; whether a dark theme with a user toggle is wanted (today the site is light only on purpose).
- **Done when:** the owner signs off on before/after screenshots; Lighthouse performance/accessibility don't drop; no public page turns ƒ.

### 10.3 AI writing assistant (product form) ✅
- `/admin/products/new` and `/[id]`: «اكتب / حسّن بالمساعد» for the description and usage, «نسّق» for the ingredients (the pasted label text only, nothing added). Plain text out (`toPlainText`), claim-word warning under the field, undo toast.
- `lib/ai.ts`: OpenAI-compatible Chat Completions by `fetch` (no SDK); per-attempt timeout and one automatic retry on the fallback model (timeout, network, 429, 503, 5xx, empty reply); no retry on 4xx, a reply cut at `max_tokens` or a 404 (`model_not_found`); `reasoning_effort` sent when set. Logs: `ai.request` per attempt and `ai.product_copy` per click (`totalMs` = auth + prep + model) — never the prompt, the reply or the key.
- Production: `gemini-3.1-flash-lite` main (~1.5 s per click), `gemini-3.5-flash` fallback, reasoning `low`. Gemini 2.5 models return 404 for this account. Measurements and decisions: `docs/AI-AGENT.md`.

### 10.4 AI settings page (`/admin/settings/ai`) ✅
- Connection (provider preset, https link with an SSRF guard, main + fallback model, thinking depth, a write-only API key sealed with `lib/secret-box.ts`, live connection test), behaviour (on/off, store instructions below the fixed rules), guardrails and limits (extra blocked words, calls per admin, timeout, retry). Stored in `settings.ai` (no migration, cache tag `ai-settings`); every empty field falls back to its `AI_*` env var.
- **Small follow-up:** after «حفظ» the «من اللوحة / من Vercel» hints only update after a page reload (the values are saved).

### 10.5 AI assistants — dashboard agent, RAG, customer assistant (plan)
- **Plan:** `docs/AI-AGENT.md` — phase A (admin chat with tools for statistics and proposed actions, an MCP server, RBAC per tool, guardrails, caching, a usage log in the DB — Vercel Hobby keeps runtime logs for one hour only), B (RAG on pgvector + `pg_trgm`), C (customer assistant with its own `CUSTOMER_AI_*` config). One session per phase.
- **Ask first:** the open decisions at the end of that file.

### Backlog (no session yet)
- ~~Shipping zones and prices editor~~ — done 2026-11-23: `/admin/settings/shipping` («الشحن» tab). Desi tiers as upper bounds (the last is open, `min` = previous max + 0.01), the same tiers for every zone, USD prices with a ₺ preview, provinces picked per zone (every province must be in a zone to save), one transaction (`saveShipping`). Pricing reads the tables live (no cache); old orders keep their `shippingTry`. No `updatedBy` on these tables (no migration).
- ~~Brand logos~~ — done 2026-11-24: brand dialog upload (`uploadBrandLogoAction` → `brands/<uuid>.webp`), shown next to the brand page title and as its `og:image`; replaced/removed logos and a deleted brand's logo are deleted from R2 after the commit. Category images (10.2) and brand logos share `components/admin/image-upload-field.tsx`.
- ~~Telegram alerts for low stock and reservations about to expire~~ — done 2026-11-24: low stock when an order takes a size's available from above its threshold to at/below it (`lowStockCrossings`, from the locked rows → once per crossing), sent after the new-order message; due soon from the cron when `paymentDueAt` enters the 15-minute window 6 h ahead (`dueSoonWindow`; awaiting payment, no receipt pending). No «sent» column: a missed cron run = a missed alert. Switches `telegram.events.lowStock` / `dueSoon` in `/admin/settings` (missing = on). Manual stock adjustments don't alert (the admin made them).
- Carrier tracking-link templates checked with a real tracking number (`features/orders/carriers.ts`).
- ~~Catalog cache refresh when stock changes through orders~~ — done 2026-11-24: `refreshCatalogStock()` (`revalidateTag(catalog, "max")`, stale-while-revalidate) after an order is created, cancelled (admin or cron expiry) or returned to stock (`changesAvailability`).
