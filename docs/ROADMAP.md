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

## Phase 9 — launch

- **Goal:** the store is live and safe.
- **Runbook:** `docs/LAUNCH.md` (owner/Claude steps in order) + `pnpm launch:ready` / `pnpm launch:site` (2026-11-21: scripts, runbook and the `fra1` region pin are in; the platform steps wait for the owner).
- **Touches:** Vercel project and env vars, the cron scheduler, DNS, CSP enforcement, the email sending domain (Resend).
- **Skills:** none.
- **Manual:** Vercel project, domain and DNS, real Turnstile keys, the Resend DNS records (Claude adds the domain in Resend and lists the records; the owner adds them at the DNS provider), the scheduler, real legal texts and store profile.
- **Done when:** every item under "After deploy" in `docs/PROJECT-BRIEF.md` is ticked; a real test order goes through each payment method; Turkish and English stay off until their translations exist.

## Phase 10 — after launch (owner's list, 2026-11-22)

Done in the session that planned this phase: the home search field (RTL icon overlap), labelled WhatsApp / call buttons on the admin order page, light mode only (`color-scheme: only light`). The AI writing assistant for the product form is item 10.3.

### 10.1 Content pages in the dashboard (legal texts and more)
- **Goal:** the owner publishes, edits, drafts, disables and adds content pages (legal texts first) from `/admin` in Markdown — no redeploy for a text change.
- **Start from:** the four drafts in `docs/legal-drafts/ar/` (owner reviewed; `[[ ]]` filled) become the first pages.
- **Touches:**
  - DB: a `content_pages` table — slug (unique), locale, title, Markdown body, status `draft | published | disabled`, `isLegal` (system page), `updatedBy`, timestamps — plus a migration and a seed that imports `content/legal/ar/*.md` (`db-change` skill; production migration only with the owner's approval).
  - Storefront: the four legal routes and new pages read the DB instead of `content/legal/**` (drop the `outputFileTracingIncludes` entry), keep `parseLegalDoc`'s title/summary rules, ● + ISR, `revalidateLocalePath` + a `tags.contentPages` tag on every admin write; footer links and the sitemap come from published pages; disabled/draft → 404 + out of the sitemap.
  - Admin: `/admin/pages` list (status tabs) + editor (title, slug, Markdown with live preview using the storefront renderer, save draft / publish / disable / delete for non-system pages), `admin-action` pattern with `updatedBy`.
  - Guards: `distance-sales` and `kvkk` can't be disabled or deleted while checkout requires consent to them (`<ConsentText>`); a new page's slug must not collide with category slugs, `RESERVED_SLUGS` or routing pathnames.
- **Skills:** `db-change`, `admin-action`, `seo-page`, `rtl-ui`.
- **Ask first:** the URL of a new page — top level `/<slug>` (shares the space with category slugs, so both sides must check collisions) or a prefix such as `/صفحات/<slug>`; whether pages need a revision history.
- **Done when:** editing a legal text in the dashboard shows on the live page within seconds without a redeploy; a disabled page is a real 404 and leaves the sitemap; checkout consent links can't be broken; `pnpm launch:ready` checks pages in the DB instead of files.

### 10.2 UI polish
- **Goal:** the storefront looks considered, not generic — same identity (`DESIGN.md`), better hierarchy, spacing, imagery and details.
- **Touches:** a design review of every storefront screen at 375px and 1280px (`design:design-critique`), then focused fixes: home (hero/banner, category tiles with images — category `imageKey` upload is still missing), product cards and page, empty/loading states, micro-interactions, footer. Admin only where it blocks daily work.
- **Skills:** `rtl-ui`, `seo-page` (public pages stay ●), `frontend-design` only if the owner approves revisiting `DESIGN.md`.
- **Ask first:** which screens feel weakest to the owner; whether a dark theme with a user toggle is wanted (today the site is light only on purpose).
- **Done when:** the owner signs off on before/after screenshots; Lighthouse performance/accessibility don't drop; no public page turns ƒ.

### 10.3 AI writing assistant (product form) ✅
- Built 2026-11-22: description / usage write-or-improve and ingredients reformat on the product form, through `lib/ai.ts` (OpenAI-compatible, Gemini expected; env `AI_API_KEY`, `AI_BASE_URL`, `AI_MODEL`). Details in `docs/AI-AGENT.md`.
- **Owner:** set the three variables on Vercel (Production) and redeploy — without them the buttons stay hidden.

### 10.4 AI assistants (dashboard agent, RAG, customer assistant)
- **Plan:** `docs/AI-AGENT.md` — phases A (admin chat with tools, MCP, RBAC, guardrails, caching, logging), B (RAG on pgvector), C (customer assistant). Plan only; one session per phase.
- **Ask first:** the open decisions at the end of that file.
