# Store design — SAM Kozmetik

The owner's design for the storefront and the admin dashboard. Every UI session works from it.

- **Live canvas:** https://claude.ai/code/artifact/4c94bcd5-315b-4ad1-a071-b4d65ac1ccf0 (private to the owner; read it with the Artifact tool, never WebFetch).
- **Copy in the repo:** `docs/design/canvas/` — taken on 2026-11-17. If the canvas changes, copy the files again and note it here.
- **`docs/design/reference-iherb.md`:** an inspiration reference extracted from another store's site (desktop only). It is **not** the store's identity. Do not copy its colours, fonts or icon names.
- **`DESIGN.md` (repo root):** written in session 5.1 from this canvas. Follow it for tokens, components and states; the canvas stays the reference for layout and copy.

The canvas files are HTML with inline styles. Read them for layout, spacing, copy and states — do not copy the markup: the real UI is Tailwind + shadcn with logical properties (`rtl-ui` skill), and all text goes through `messages/ar.json`.

## Files

| File | What it holds | How to pick a screen |
|---|---|---|
| `Main.dc.html` | The whole storefront as one interactive mobile prototype (390×844) | `start` in its `data-props`: `home`, `list`, `skeleton`, `noresults`, `product`, `oos`, `toast`, `cart`, `confirm`, `empty`, `checkout`, `errors`, `alert`, `order`, `track`. Each screen is an `<sc-if value="{{isHome}}">`-style block |
| `States.dc.html` | State library: skeleton, toast, banner, modal, alert | static |
| `OrderStates.dc.html` | Order page special states: receipt under review, receipt rejected, reservation expired, shipped | static, four columns |
| `Admin.dc.html` | Dashboard on desktop (1440) | `start`: `overview`, `orders`, `order`, `products`, `import`, `inventory`, `settings` |
| `AdminMobile.dc.html` | Dashboard on mobile (390) | `start`: `orders`, `home`, `order`, `reject`, `products`, `add`, `addfilled`, `adderrors` |
| `canvas.json` | Index: artboard titles and order | — |

The canvas also has thin wrapper artboards (`S-*.dc.html`, `A-*.dc.html`, `M-*.dc.html`) that only import one of the files above with a `start` value. They are not copied; the roadmap names screens by those wrapper names (`S-Cart` = `Main` with `start="cart"`, `A-Orders` = `Admin` with `start="orders"`, `M-Add` = `AdminMobile` with `start="add"`).

## Identity (read from the canvas — now tokens in `globals.css`, see `DESIGN.md`)

| Role | Value |
|---|---|
| Font | IBM Plex Sans Arabic, 400 / 500 / 700 |
| Brand | `#0F6B5C`; hover `#0B5246`; tint `#E3F1EE` |
| Buy action | `#F5A000` with text `#2B1700` |
| Sale / discount | `#B3240F` (also `#C62A12`) |
| Text | `#181B1F`; secondary `#5F6368`; faint `#8A8F94` |
| Lines | `#CCCCCC`, `#E0E0E0` |
| Surfaces | page `#F4F6F5`, cards `#FFFFFF`, admin canvas `#EEF0EF` |
| Link | `#1558A6`; hover `#004588` |
| Error | bg `#FDECE9`, text `#8E1B0B` |
| Warning | bg `#FFF4DB`, text `#5C3F00` |
| Info | bg `#EAF2FC`, text `#0E3F7A` |
| Radius | 12px default, 999px pills, 50% icon buttons, 4px small tags |
| Type scale | 12 / 13 / 14 / 16 / 18 / 20 / 22 / 24 (admin headings up to 30) |
| Touch targets | 44–48px |

The prototype exposes the brand colour as a tweak with four options; `#0F6B5C` is the default and the one to use.

## Not designed — derive from the same language

- The storefront on desktop (the canvas is mobile only) — owner chose a wide responsive layout; rules in `DESIGN.md` §4.
- Sign-in, sign-up and the customer account.
- Legal pages.
- Categories and brands in the dashboard.
- A separate search results page (reuse the product list).

## Where the build differs from the canvas (owner's decisions, 2026-11-17)

| Canvas | Build | Why |
|---|---|---|
| Checkout address is one field, "العنوان بالتفصيل" | Three required fields: neighbourhood, street, building number (plus the optional ones in `addressFieldsSchema`) | Keeps the existing schema; no migration |
| "استبدال" button on a receipt that is under review | No button. One pending receipt per order stays the rule | Existing business rule |
| Tracking by order number + phone | Built as designed, **with** an attempt limit | New server feature (session 7.4) |
| Product accordion: description, how to use, ingredients… | New translation columns `usage` and `ingredients` (nullable) next to `description` and `warnings` | Non-destructive migration (session 6.2) |
| Desktop order details in a drawer over the list (`A-Order`) | A page `/admin/orders/<number>` (two columns on desktop, the canvas layout on mobile); back returns to the list | A real URL the two admins can share; same page on both sizes (Claude, session 8.1) |
| Product draft saves with a name only (`M-Add`) | A draft needs the name, a category (with its sub-category) and a price, like publishing; publishing also needs a photo | The DB requires `category_id` and a positive price — no migration (Claude, session 8.2) |
| Product status filter «الكل» includes archived (`A-Products`) | «الكل» hides archived products; they have their own «مؤرشف» tab (restore as draft from there) | Archived products are gone from the store; the default list is what is on sale or being prepared (Claude, session 8.2) |
| Archive only in the desktop table (`A-Products`) | Also at the bottom of the product form, so it works from a phone | The mobile cards have no actions besides the star (Claude, session 8.2) |
| One "description" field (`M-Add`) | Description, how to use, ingredients and warnings in the «الوصف» section; a brand select when brands exist | The store's product page shows all four (session 6.2) |
| Adjust-stock dialog: quantity + reason (`A-Inventory`) | Also a movement type (توريد، جرد، بيع بالمحل، تالف، منتهي الصلاحية) that fixes the sign; a live «after the change» line; on hand never below reserved | The type goes into `stock_movements.type`, so the log says what happened, not just a note (Claude, session 8.4) |
| Restock table and batches side by side (`A-Inventory`) | Side by side from 1400px; stacked below (and cards on mobile — no mobile design for inventory) | At 1280 the restock table would scroll sideways (Claude, session 8.4) |
| Overview «يحتاج إجراء الآن»: four cards (`A-Overview`, `M-Home`) | Five: «طلبات جديدة» added (COD and confirmed orders waiting to be prepared); low stock uses each size's alert threshold, not "five or less" | A new order is the first thing the admins act on (Claude, session 8.6) |
| Overview KPI cards with sparklines; «حسب الحالة» always the last 7 days | No sparklines; status counts follow the selected range (today / 7 / 30 days); the daily chart and best sellers stay at the last 7 days | Fewer queries; one range for the figures at the top (Claude, session 8.6) |
| KPIs "vs yesterday" | Today until now vs yesterday until the same hour (7 / 30 days the same way) | A day in progress compared with a full day always looks down (Claude, session 8.6) |
| Batches near expiry: read-only list (`A-Inventory`) | A «خلصت» button per batch (confirm) hides it; a «السجل» link per restock row filters the movements log (`?variant=`) | Batches are display only — without it a used-up batch would stay listed forever (Claude, session 8.4) |
| Low-stock card says «خمس قطع أو أقل» | Per-size threshold, or the default from settings (3) | Roadmap rule; `lowStockThreshold` per size (Claude, session 8.4) |
| Free-shipping threshold in ₺ (`A-Settings`) | Entered in USD like product prices, with its ₺ value at the current rate under the field; the flat fee too | Owner, 2026-11-20 — the code keeps USD cents |
| One bank account (holder + IBAN) in store info (`A-Settings`) | A «الحسابات البنكية» card: several accounts (bank, holder, IBAN or account number, currency, instructions, shown/hidden), each saved at once in a dialog | Owner, 2026-11-20 — the order page already lists several |
| Four Telegram toggles (`A-Settings`) | Two: new order, receipt uploaded — plus the chat id field. Low stock and expiring reservation are not sent yet | Owner, 2026-11-20 — later task |
| «إعادة تعيين كلمة المرور» for the other admin | Sends that admin the normal reset email (confirm dialog); hidden when email isn't configured | Owner, 2026-11-20 — nobody sets another admin's password |
| Store info: name, WhatsApp, address | Also phone, email, hours, map link, social links and footer text (all of `store_profile`); only the name is required | The footer and JSON-LD read them (Claude, session 8.5) |
| No home banner in settings | A «بانر الرئيسية» card (show/hide, texts, button target) with a live preview (phone / wide), colour theme (green, orange, red, dark), alignment, size, button colour, an optional photo (background or beside the text) and a start/end schedule | Decided 2026-11-17 to edit it in settings; the extra options and preview by the owner (2026-11-20) |

## Open points — ask the owner at the start of the session that needs them

- **Home promo banner ("عرض الأسبوع"):** decided (2026-11-17): the `home_banner` settings key (JSONB, no migration), edited in settings (8.5).
- **Price changed between cart and order** (the `price` scenario): decided (2026-11-17): the checkout sends the TRY total the customer saw (`expectedTotalTry`) as a comparison value only; a mismatch returns `PRICE_CHANGED` and the alert asks the customer to confirm the new total.
- **Carrier tracking link** on the shipped state: decided (2026-11-17): a fixed carrier list in code (`features/orders/carriers.ts`), matched by `carrierName`. No per-number deep link is confirmed yet, so the button opens the carrier's tracking page (Aras, DHL eCommerce/MNG) and the customer pastes the copied number; other carriers show the number + copy only.
- **Toast:** `sonner` approved (2026-11-17).
- **Free-shipping threshold:** decided (2026-11-20): entered in USD with a ₺ preview; stored as USD cents.
- **Bank account:** decided (2026-11-20): several accounts.
- **"آخر طلب من هذا الجهاز":** decided (2026-11-17): the tracking token in plain `localStorage` (`features/orders/last-order.ts`), written after checkout or a successful lookup; number, total and status come from the server.
- **Order number format:** the canvas shows `SK-10482`; the database holds the integer (`10482`). The prefix is display only.
- **New libraries need approval:** Markdown rendering (`react-markdown`, approved), a spreadsheet library (`exceljs`, approved 2026-11-21), and an email provider (Resend, approved).
- **Excel import (`A-Import`):** decided (2026-11-21): our own template (download button), SKU as the key; the canvas's inline card on the products list became its own page `/admin/products/import` (the button stays on the list).
- **Placeholders in the canvas** (`[IBAN المتجر]`, `[اسم صاحب الحساب]`, `[اسم شركة الشحن]`) are real values the owner supplies — never invent them.
