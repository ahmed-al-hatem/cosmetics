# DESIGN.md — SAM Kozmetik

The store's visual system, written from the owner's canvas (`docs/design/canvas/`, 2026-11-17).
Every UI session follows this file. Where a screen is designed, the canvas wins on layout and copy;
this file wins on tokens, components and rules. `docs/design/reference-iherb.md` is not part of it.

Tokens live in `src/app/globals.css`. Use the Tailwind names in the tables — never a raw hex in a component.

## 1. Character

A neighbourhood pharmacy-and-beauty shop, online: calm, clean, trustworthy, quick to buy from on a phone.

- **Green is the shop.** `#0F6B5C` carries identity, navigation and confirmation (header bar, primary buttons, active tab, success).
- **Orange is buying.** `#F5A000` appears on the one button that puts money in motion — add to cart, place order. **One orange button per area.** Never decoration.
- **Red is price or problem.** Discount flags and errors only.
- **Blue is a link or information.** Text links, info banners, the focus ring.
- White surfaces, generous 12px corners, no gradients, one soft shadow (the header bar). Product imagery does the colour work.

## 2. Colour tokens

| Role | Value | Tailwind | Use |
|---|---|---|---|
| Brand | `#0F6B5C` | `primary` | Header bar, primary button, active tab, trust-row icons |
| Brand hover | `#0B5246` | `primary-hover` | Hover/pressed on primary |
| Brand tint | `#E3F1EE` | `accent` / `success` | Active-tab pill, success banner, "free shipping reached" |
| Buy | `#F5A000` / text `#2B1700` | `buy` / `buy-foreground` | Add to cart, place order |
| Buy hover | `#DB8F00` | `buy-hover` | Hover on buy |
| Sale / destructive | `#B3240F` | `destructive`, `sale` | Irreversible action, field error text, discounted price |
| Sale flag | `#C62A12` | `sale-flag` | "−15%" corner flag, cart count on the bottom tab |
| Text | `#181B1F` | `foreground` | Body and headings |
| Text strong-soft | `#3D4247` | `foreground-soft` | Dialog body, inactive tab label |
| Text secondary | `#5F6368` | `muted-foreground` | Hints, old price, meta |
| Text faint | `#8A8F94` | `faint` | Placeholder-level text only (not for meaning) |
| Line | `#E0E0E0` | `border` | Card and section borders, header bottom line |
| Field line | `#CCCCCC` | `input` | Inputs, secondary (neutral) buttons |
| Page | `#FFFFFF` | `background` | Storefront page (the canvas phone is white) |
| Soft surface | `#F4F6F5` | `muted` | Empty-state discs, desktop page gutters, footer |
| Panel surface | `#EEF3F1` | `surface` | Trust strip, grouped info panels |
| Admin canvas | `#EEF0EF` | `admin-canvas` | Dashboard background (phase 8) |
| Link | `#1558A6` / hover `#004588` | `link` / `link-hover` | Text links |
| Focus ring | `#1558A6` | `ring` | 2px outline, 2px offset, on every focusable element |
| Disabled | `#EDEDED` / text `#5F6368` | `disabled` / `disabled-foreground` | "Out of stock" button |
| Disabled field | `#F5F5F5` | `disabled-field` | Disabled inputs |
| Toast | `#1F2328` | `toast` | Neutral toast |
| Skeleton | `#E9ECEB` → `#F6F8F7` | `skeleton` / `skeleton-shine` | Shimmer |

Status pairs (background / text — always together, icon in `currentColor`):

| Status | Background | Text | Tailwind |
|---|---|---|---|
| Error | `#FDECE9` | `#8E1B0B` | `error` / `error-foreground` |
| Warning | `#FFF4DB` | `#5C3F00` | `warning` / `warning-foreground` |
| Info | `#EAF2FC` | `#0E3F7A` | `info` / `info-foreground` |
| Success | `#E3F1EE` | `#181B1F` (icon `#0F6B5C`) | `success` / `success-foreground` |
| Shipped (admin badge only) | `#ECEFFB` | `#303F86` | `shipped` / `shipped-foreground` |

The error toast uses `#8E1B0B` as background with white text.

No dark mode — the canvas has none. `dark:` classes in shadcn components never activate.

## 3. Typography

**IBM Plex Sans Arabic** (400 / 500 / 700), self-hosted by `next/font` in `src/app/[locale]/layout.tsx` as `--font-arabic` (Latin glyphs come from the same family, so prices and `SAM Kozmetik` match). No other family.

| Step | Size / line | Weight | Use |
|---|---|---|---|
| `text-xs` | 12 / 16 | 400–700 | Badges, tab labels, flags |
| `text-[13px]` (`text-caption`) | 13 / 18 | 400 | Hints, field errors, breadcrumbs, shipping strip |
| `text-sm` | 14 / 20 | 400 | **Body default** |
| `text-base` | 16 / 24 | 700 | Buttons, header title on inner pages, inputs (16px stops iOS zoom) |
| `text-lg` | 18 / 24–26 | 700 | Section headings (h2), dialog titles |
| `text-xl` | 20 / 28 | 700 | Wordmark, empty-state titles |
| `text-[22px]` (`text-title`) | 22 / 30 | 700 | Page titles (h1) |
| `text-2xl` | 24 / 30 | 700 | Product price on the product page, promo headline |
| `text-4xl` | 40 / 46 | 700 | Promo discount figure only |

Rules (from `rtl-ui`): `leading-relaxed` for running text, `leading-snug` for headings; no `uppercase`, `tracking-*` or `italic` on Arabic. 500 is for emphasis inside body text; headings and buttons are 700. Numbers are Latin digits through `@/utils/format`.

## 4. Spacing and layout

- 4px base. Common steps: 4, 6, 8, 10, 12, 14, 16, 20, 24 (`1`, `1.5`, `2`, `2.5`, `3`, `3.5`, `4`, `5`, `6`).
- **Page gutter 12px on mobile** (`px-3`), 16px from `md`, 24px from `lg`.
- Vertical rhythm between home sections: 20px (`gap-5`). Inside a section: 12px (`gap-3`).
- Product grid gap 12px.
- **Touch targets ≥ 44px** (`min-h-11`, icon buttons `size-11`); main buttons and inputs 48px (`h-12`).

### Shell (mobile, 390px)

```
┌──────────────────────────────┐
│ SAM Kozmetik       ₺  👤  🛒(2) │  brand bar — 56px, primary, white text, soft shadow
├──────────────────────────────┤
│                              │
│            page              │
│                              │
├──────────────────────────────┤
│  🏠     ▦      🛒     📦      │  bottom tabs — 64px, white/92% + blur, top line
└──────────────────────────────┘
```

- The bar is sticky at the top. The 40px shipping strip above it was removed (owner, 2026-11-22, session 10.2); the currency toggle is one round icon in the bar (shows the current symbol, a tap switches).
- Bottom tabs: Home, Categories, Cart (red count badge), My orders. Active tab = brand text, 700, tint pill 52×30 behind the icon. **Hidden on the product, cart and checkout pages** — those have a sticky buy bar instead.
- The footer sits after the page content, above the tab-bar space.
- Inner pages (product, cart, checkout) replace the wordmark with a back button (flips in LTR) and the page title, as in the canvas — built with those pages.
- Tab targets: Home `/`, Categories `/products` (all products, session 6.1), Cart `/cart`, My orders `/track` (session 7.4). Until those pages exist the links land on the 404 page.

### Desktop (owner's decision, 2026-11-17: wide responsive layout)

The canvas is mobile only. On desktop the same identity widens instead of floating a phone column:

- From `md` (768px): the bottom tabs disappear; their links move into the brand bar (wordmark at the start, links in the middle, cart at the end). From `lg` the bar grows to 64px.
- Content is centred in `max-w-6xl` (1152px) with the gutters above; the brand bar stays full-bleed with their content in the same container.
- Product grids: 2 columns (mobile) → 3 (`md`) → 4 (`lg`) → 5 (`xl`). Horizontal scrollers (categories, featured) become wrapped rows or grids from `md`.
- Product page from `md` (session 10.2; was `lg`): gallery and buy box side by side (gallery at the start, square, sticky under the 64px bar — `top-20`). Cart and checkout from `lg`: lines/form at the start, summary card sticky at the end.
- The footer becomes a 3–4 column grid from `md`.
- Search in the bar on desktop arrives with search (session 6.4).

## 5. Radius and elevation

| Token | Value | Use |
|---|---|---|
| `rounded-sm` | 4px | Skeleton text lines, small tags |
| `rounded-lg` | **12px (default)** | Buttons, inputs, cards, banners, toasts, tiles |
| `rounded-xl` | 16px | Dialogs, product hero image |
| `rounded-2xl` | 20px | Home promo banner |
| `rounded-full` | 999px / 50% | Pills, badges, search box, icon buttons, category discs |

Corner flags use the logical corner pair `rounded-ss-lg rounded-ee-lg` (flag sits at the start-top corner).
Elevation: only the brand bar has a shadow (`shadow-bar`: `0 2px 8px rgba(106,115,129,.12)`). Overlays use `bg-black/50`. Everything else is flat with a 1px `border`.

## 6. Components

All from `src/components/ui` (shadcn, adapted). Variants below are the only ones to use on the storefront.

### Button (`button.tsx`)
| Variant | Look | When |
|---|---|---|
| `buy` | orange, `#2B1700` text | The one purchase action in an area |
| `default` | green, white text | Primary non-purchase action (track order, browse products, confirm in an alert) |
| `outline` | white, 1px green border, green text | Secondary action (clear filters, retry, ask on WhatsApp) |
| `neutral` | white, 1px `#CCCCCC` border, `#2B2F33` text | Safe choice in a dialog ("Keep the product") |
| `destructive` | `#B3240F`, white text | Irreversible action |
| `ghost` / `link` | — | Icon buttons in bars; inline text links |

Sizes: `lg` 48px (default on the storefront: every full-width action), `default` 44px (card add-to-cart), `sm` 36px (admin only), `icon` 44×44 round.
Busy state: stays in place, disabled, spinner + "…ing" label (e.g. "جارٍ إرسال الطلب…") — never moves or disappears, so an order can't be sent twice. Disabled-out-of-stock: `disabled` colours, not opacity.
Press feedback: `active:scale-[.96]` (off under reduced motion).

### Input / Select / Checkbox
48px high, 12px radius, `#CCCCCC` border, 16px text, 12px inline padding. Label above in 700, hint below in 13px `muted-foreground`.
Focus: 2px `ring` outline with 2px offset and a `ring`-coloured border. Error: `destructive` border, message below in 13px `destructive`, shown after the first submit and cleared as soon as the field is edited. Disabled: `disabled-field` background.
Phones, IBAN, tracking numbers and emails: `dir="ltr"`.

### Badge
Pill, 12px 700. `count` (white on brand bar / `sale-flag` on the tab bar, min 20px), `sale` (red flag), `muted` (`#3D4247` "out of stock" flag), `success`, `warning`.

### Product card (session 6.1)
Image tile 150px (12px radius, neutral tint), name in 2 lines (40px fixed height), price 17px 700 (sale price in `sale`), old price `<s>` 13px, alternate currency 12px `muted-foreground`, 44px add button (`buy`, or `disabled` when out of stock). Flags at the start-top corner.

### Dialog (confirmation modal) and Alert dialog
White, 16px radius, 20px/16px padding, title 18/26 700, body `foreground-soft`.
- **Confirmation modal** — before a user action that loses something. Closes on outside click and Back. Buttons side by side, **safe button first** (start), destructive second.
- **Alert dialog** — the system changed something the user must know before continuing (price, stock). Only closes by an explicit choice; buttons stacked, primary first.

### Sheet
Slides from the inline end on desktop (filters), from the bottom on mobile. Same radius on the free edge.

### Skeleton
Same box sizes as the final content so nothing jumps. Shown only when loading takes more than 300ms. Shimmer `skeleton` → `skeleton-shine`, 1.3s linear; static under reduced motion. Never a spinner for page content.

## 7. States (`src/components/states`)

| Component | Purpose | Rules |
|---|---|---|
| **Toast** (`sonner`, `<Toaster>` in the store layout) | Result of something the user just did | One at a time, bottom of the screen above the tab/buy bar, 5s. Dark `toast` surface, white text, optional underlined action ("عرض السلة", "تراجع") and a 44px close. **Errors stay until closed** and carry a clear action ("إعادة المحاولة"), on the `error-foreground` surface. Wording: what happened, past tense — the action keeps its name ("أضف للسلة" → "أُضيف المنتج للسلة"). |
| **Banner** | A condition that is true while the page is open | `info` / `warning` / `error` / `success` tones, 12px radius, 10/12px padding, 18px icon at the start. Stays while the condition holds. `role="alert"` only for errors, otherwise `role="status"`. |
| **Empty state** | Nothing to show yet | Centred: 96–104px `muted` disc with a 40px icon, 20–22px title, one line of `muted-foreground`, **one** way forward (button). Says what to do next, not how it feels. |
| **Error page** | Not found / server error | Title, one sentence, one exit. Never `error.message`. |

## 8. Icons

Lucide, stroke 1.8, 22–24px in bars, 18px in banners and strips, `aria-hidden` unless the icon is the only label (then the button gets `aria-label`). Directional icons (back, chevrons) flip with `rtl:-scale-x-100`; cart, search, truck, check do not.

## 9. Motion

Motion answers the user; the page does not perform on its own.

| Moment | Motion |
|---|---|
| Button press | scale .96, 120ms |
| Colour changes | 180ms ease |
| Tab pill | background 200ms |
| Cart count changes | bump: scale 1 → 1.35 → 1, 350ms |
| Toast in | rise 10px + fade, 260ms `cubic-bezier(.2,.8,.2,1)` |
| Dialog in | fade + scale .95 → 1, 200ms; sheet slides 300ms |
| Accordion open | rise 260ms |

No entrance animations on page sections, no hover lifts on cards. `prefers-reduced-motion`: every animation off, spinners slowed to 2s, press scale off (handled globally in `globals.css`).

## 10. Writing

Arabic, plain and close (the canvas voice: «سلتك فاضية»، «ما لقينا منتجات مطابقة»). Buttons say exactly what happens. Errors say what went wrong and how to fix it, never apologise. No therapeutic or medical claims. All text from `messages/ar.json`.

## 11. Accessibility floor

Contrast AA on every pair above (orange buttons use dark `#2B1700` text for this reason). Visible focus ring everywhere. Touch targets ≥ 44px. Every page has one `h1`. Live regions: toast `status` (errors `alert`), cart count `status`. Form errors linked with `aria-describedby`, an error summary with "show the first" on long forms.
