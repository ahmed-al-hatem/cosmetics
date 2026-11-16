# Roadmap — remaining phases

One row = one session. Order approved by the owner on 2026-11-17: storefront (6–7) before the dashboard (8).
Every session ends the same way: `pnpm typecheck`, `pnpm lint`, `pnpm test:unit`, `pnpm build` clean → commit → push → CI green → tick the session here.
Mark a session done by adding ✅ after its number.

## Phase 5 — access and identity

### 5.1 Admin and customer sign-in
- **Goal:** browser login works; the Better Auth rate limit becomes active.
- **Touches:** `app/api/auth/[...all]/route.ts`, the `/login` form, sign-out, validation of `?next=` against open redirects, `features/auth/components`.
- **Skills:** `rtl-ui`, `client-state`.
- **Manual:** none.
- **Done when:** an admin signs in from the browser and reaches `/admin`; a customer account cannot open `/admin` (404); the 6th wrong password in 10 minutes returns 429; `?next=https://evil.example` is ignored.

### 5.2 Visual identity
- **Goal:** an approved design language for the store.
- **Touches:** `DESIGN.md` (rewritten as the store's own), tokens in `globals.css`, the Arabic font (`next/font`, `--font-arabic`), first shadcn components, header and footer in `components/layout`.
- **Skills:** `frontend-design` (once), `rtl-ui`.
- **Manual:** the owner reviews and approves the proposed design; logo file if there is one.
- **Done when:** the owner approved `DESIGN.md`; header and footer render correctly at 375px in RTL and in a temporary LTR check; the cart badge is mounted.
- **Note:** today's `DESIGN.md` is only an inspiration reference from another store's site. Keep it under another name (for example `docs/design-reference.md`) when the real one is written.

## Phase 6 — catalog storefront

### 6.1 Category page
- **Goal:** browse products by category.
- **Touches:** `features/catalog/server` (queries), `[category]` page, filters in the URL, `RESERVED_SLUGS` + its test, pagination.
- **Skills:** `seo-page`, `rtl-ui`.
- **Manual:** none.
- **Decisions at the start:** `nuqs` or manual `searchParams`; URL shape of the brand page.
- **Done when:** the page is ● in `pnpm build`; a missing or inactive category returns a real 404; filter URLs carry a canonical to the base page; `revalidateLocalePath` is proven to refresh a page with an Arabic slug under `next start`.

### 6.2 Product page
- **Goal:** the page that sells and ranks.
- **Touches:** `products/[slug]`, `components/seo/JsonLd`, gallery, variant picker, add-to-cart, both prices (TRY and USD) in the HTML, related products.
- **Skills:** `seo-page`, `rtl-ui`, `client-state`.
- **Manual:** none.
- **Done when:** `Product` JSON-LD validates; an archived product returns 404 and an out-of-stock one returns 200 with `OutOfStock`; the price equals the cart price for the same rate; the page is ●.

### 6.3 Home, sitemap and currency switch
- **Goal:** the entry page and what search engines need.
- **Touches:** home (featured, best sellers, categories), `sitemap.ts`, `robots.ts`, `Organization` / `LocalBusiness` JSON-LD, currency cookie + country default in `proxy.ts`, a new CSP entry if any host is added.
- **Skills:** `seo-page`, `rtl-ui`.
- **Manual:** none.
- **Done when:** the sitemap lists every active product, category and static page; switching currency does not turn any page ƒ; checkout copy states clearly that payment is in TRY.

### 6.4 Search and brand pages
- **Goal:** find a product by name or brand.
- **Touches:** `pg_trgm` search over `search_text`, results page, brand page, routes in `routing.ts`, `WebSite` + `SearchAction` JSON-LD.
- **Skills:** `seo-page`, `rtl-ui`.
- **Manual:** none.
- **Decisions at the start:** localized or ASCII URLs for search and brands.
- **Done when:** "مرطب للبشره" finds "مُرطِّب للبشرة"; the results page is `noindex`; new first segments are in `RESERVED_SLUGS`.

### 6.5 Legal pages
- **Goal:** the four legal pages, statically generated.
- **Touches:** `/privacy`, `/returns`, `/distance-sales`, `/kvkk`, Markdown rendering, narrowing `outputFileTracingIncludes`.
- **Skills:** `seo-page`, `rtl-ui`.
- **Manual:** the owner supplies the real texts (placeholders stay until then); approval of a Markdown library.
- **Done when:** the four pages are ●; the footer links to them; the checkout consent checkbox links to the right two.

## Phase 7 — buying

### 7.1 Cart
- **Goal:** a cart priced by the server.
- **Touches:** `/cart` with `priceCartAction`, quantity stepper, messages for `reduced` and `unavailable`.
- **Skills:** `rtl-ui`, `client-state`.
- **Manual:** none.
- **Done when:** nothing renders before `useCartHydrated()`; a reduced or unavailable line updates the store and tells the customer; the sticky checkout button works at 375px.

### 7.2 Checkout
- **Goal:** create a real order from the browser.
- **Touches:** the checkout form (react-hook-form + `checkoutSchema`), Turnstile widget, province and district lists, a shipping quote that reuses the logic in `createOrder` (extract, do not copy), consent checkboxes, the idempotency key.
- **Skills:** `rtl-ui`, `client-state`.
- **Manual:** none (Cloudflare test keys locally).
- **Done when:** an order is created for each enabled payment method; the shipping shown equals the shipping stored; a double submit returns the same order; `OUT_OF_STOCK` syncs the cart.

### 7.3 Order page
- **Goal:** tracking and receipt upload without a login.
- **Touches:** `/order/[token]`, status timeline, bank accounts, receipt upload with client-side compression, WhatsApp link, countdown to `paymentDueAt`.
- **Skills:** `rtl-ui`, `client-state`.
- **Manual:** none.
- **Done when:** a phone photo over 4 MB is compressed and uploaded; a second upload while one is under review is refused with the Arabic message; the page is `noindex`.

### 7.4 Customer account
- **Goal:** customers sign up and see their orders and addresses.
- **Touches:** sign-up, `/account` (orders, addresses), saved address in checkout.
- **Skills:** `rtl-ui`, `client-state`.
- **Manual:** none.
- **Decisions at the start:** password reset needs a way to reach the customer — there is no email provider in the stack. Choose: add one, or reset through the admins.
- **Done when:** a customer sees only their own orders and addresses; a saved address can be used at checkout; sign-up is rate-limited.

## Phase 8 — admin dashboard

### 8.1 Orders
- **Goal:** run orders day to day.
- **Touches:** admin layout and navigation, orders list (filters in the URL, 25 per page), order detail, transitions, receipt review action, extend or remove the payment window.
- **Skills:** `admin-action`, `rtl-ui`, `client-state`.
- **Manual:** none.
- **Done when:** every transition from the UI writes history with the admin's id; rejecting a receipt requires a reason; a banned admin is refused.

### 8.2 Products
- **Goal:** create and edit products.
- **Touches:** product form (translations, variants, prices in USD), image upload with client-side downscale, slug generation, archive.
- **Skills:** `admin-action`, `rtl-ui`, `client-state`.
- **Manual:** none.
- **Done when:** a saved product appears on the storefront without a redeploy; images land in R2 as WebP with no EXIF; archiving returns 404 on the storefront.

### 8.3 Categories and brands
- **Goal:** manage the catalog structure.
- **Touches:** category CRUD (2 levels), brand CRUD, ordering, archive.
- **Skills:** `admin-action`, `rtl-ui`.
- **Manual:** none.
- **Done when:** a reserved slug is refused; a third level is refused; editing a category refreshes its page.

### 8.4 Inventory
- **Goal:** keep stock correct.
- **Touches:** manual movements (restock, store sale, count adjustment, damaged, expired), expiry batches, low-stock list.
- **Skills:** `admin-action`, `rtl-ui`.
- **Manual:** none.
- **Done when:** every change writes `stock_movements` with the admin and a note; stock never goes below reserved; low-stock uses the per-variant threshold or the default.

### 8.5 Settings
- **Goal:** everything the admins tune.
- **Touches:** store profile, exchange rate, shipping zones and rates, bank accounts, payment methods, reservation windows, Telegram chat id; merging `store_whatsapp` into `store_profile`.
- **Skills:** `admin-action`, `rtl-ui`, `client-state`.
- **Manual:** the owner enters real store values.
- **Done when:** a new exchange rate adds a row and refreshes every price; disabling a payment method hides it at checkout; the footer shows the saved profile.

### 8.6 Excel import
- **Goal:** load the ~500 products from a sheet.
- **Touches:** upload, column mapping, preview with row errors, import in a transaction.
- **Skills:** `admin-action`, `rtl-ui`.
- **Manual:** approval of the spreadsheet library (not in the locked stack yet); a sample of the owner's sheet.
- **Done when:** importing the same file twice creates no duplicates; a bad row is reported and nothing is half-imported; initial stock goes through `applyStockMovement`.

## Phase 9 — launch

- **Goal:** the store is live and safe.
- **Touches:** Vercel project and env vars, the cron scheduler, DNS, CSP enforcement.
- **Skills:** none.
- **Manual:** Vercel project, domain and DNS, real Turnstile keys, the scheduler, real legal texts and store profile.
- **Done when:** every item under "After deploy" in `docs/PROJECT-BRIEF.md` is ticked; a real test order goes through each payment method; Turkish and English stay off until their translations exist.
