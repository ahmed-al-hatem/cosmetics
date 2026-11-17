# DESIGN.md — iHerb storefront design language

Reference extracted from the live site (nl.iherb.com, en-NL locale, signed out, desktop viewport 1150px) on 2026-11-17.
Pages reviewed: home, category listing (`/c/supplements`), product detail, mega menu, empty basket.
Values are computed styles read from the DOM unless marked *(observed)*, which means judged from screenshots.

Not reviewed: mobile viewports, checkout, account pages, RTL locales. Treat those as unknown, not as "same as desktop".

---

## 1. Character

A dense, utilitarian health-retail UI. White canvas, one saturated brand green carrying the header and confirmations, orange reserved for the buy action, red reserved for discounts. Product photography on pale grey tiles does the visual work; chrome stays flat, with hairline borders instead of shadows. Shapes are soft: 8px on cards and buttons, full pills on chips and search, perfect circles for category and carousel controls.

Rules of thumb:

- Flat. One shadow in the whole system (under the header).
- Colour is semantic, never decorative: green = brand / trust / selected, orange = add to basket, red = price reduction, blue = text link, gold = promo and stars.
- Text is near-black on white; grey is for secondary facts (sold counts, old prices, breadcrumbs).
- Motion is short and functional (0.1–0.3s). Nothing animates on scroll.

---

## 2. Colour tokens

### Brand and action

| Token | Hex | Use |
|---|---|---|
| `green-600` (brand) | `#458500` | Header bar, primary filled button, carousel arrow glyphs, "LIVE" tag, icon tint |
| `green-700` | `#376B00` | Hover on brand green |
| `green-800` | `#254800` | Active/focus border on green buttons |
| `green-text` | `#2C7500` | Text and border of a selected pill / page number |
| `green-tint` | `#E5F8E6` | Selected pill background, trust banner |
| `green-wash` | `#E3EDE2` | "Quality Promise" section band |
| `green-wash-light` | `#F3F7F2` / `#F2F7EC` | Card header strip, light brand tint |
| `green-flag` | `#0A6B3C` | Product flags ("Quality pick") |
| `orange-500` (buy) | `#F38A00` | Add to basket (solid) |
| `orange-600` | `#EF6C00` | Gradient end: `linear-gradient(#F38A00, #EF6C00)` on listing-card buy button |
| `orange-700` | `#B66700` | Active/focus border on orange buttons |
| `red-sale` | `#D82F15` | Discounted price, "30% off code" lines |
| `gold-promo` | `#DDB777` | Promo pill in the utility bar |
| `star` | `#FAC627` | Rating stars |

### Text

| Token | Hex | Use |
|---|---|---|
| `text-strong` | `#000000` | Default body |
| `text` | `#181B1F` | Headings, footer links, labels |
| `text-soft` | `#333333` | Product titles, section titles |
| `text-muted` | `#666666` | Old price (struck through), sold counts, breadcrumbs |
| `text-faint` | `#747474` / `#999999` | Disabled, pagination arrows |
| `link` | `#1976D2` | Default anchor colour |
| `link-strong` | `#126CC5` / `#1558A6` | "Shop all", "Find out more" (underlined) |
| `link-hover` | `#004588` | Link hover, with underline |

### Surface and line

| Token | Hex | Use |
|---|---|---|
| `surface` | `#FFFFFF` | Page, cards |
| `surface-warm` | `#FAFAF8` | Footer, category circles, icon chips |
| `surface-tile` | `#F7F8F7` | Product image tile, info callouts |
| `surface-grey` | `#F5F5F5` / `#F0F0F0` | Disabled stepper button, toolbars |
| `surface-info` | `#F4F8FD` | Blue info panel |
| `surface-dark` | `#141C30` | Dark promo band |
| `scrim` | `rgba(0,0,0,.5)` | Slide counter pill, overlays |
| `line` | `#CCCCCC` | Inputs, outline buttons, carousel arrows |
| `line-soft` | `#E0E0E0` / `#E9EAE6` | Card outlines, dividers, locale pill |
| `line-faint` | `#F0F0F0` | Inner separators |

Borders are 1px (rendered 0.8px). Selected thumbnail uses a 2–3px `green-600` border.

### Elevation

Only one: `box-shadow: 0 2px 8px rgba(106,115,129,.12)` under the green header bar. Cards, menus and popovers use a 1px border instead.

---

## 3. Typography

### Families

```css
/* Latin UI */
font-family: FontBrandedPrimary, FontBrandedSecondary, FontBrandedFallback, sans-serif;
/* FontBrandedPrimary   = Lato, 400 and 700 (lato-regular-v2.woff2, lato-bold-v2.woff2) */
/* FontBrandedSecondary = Droid Kufi regular: the Arabic face in the same stack */

/* CMS banners and some header copy */
font-family: FontUniversalPrimary, FontUniversalSecondary, FontUniversalFallback, sans-serif;
/* FontUniversalPrimary = Noto Sans, 300 / 400 / 500 / 700 */
```

To reproduce: Lato 400/700 for the interface, Noto Sans 400/500/700 for marketing banners, Droid Arabic Kufi (or Noto Kufi Arabic) for Arabic.

Only two weights matter in the UI: 400 and 700. 500 appears only in Noto Sans promo text. No italics, no uppercase styling except small tags, no letter-spacing adjustments.

### Scale

| Role | Size / line-height | Weight | Colour |
|---|---|---|---|
| Hero banner title (on image) | 32 / 40 | 700 | white or black per banner |
| Page title (category H1) | 24 / 30 | 700 | `#000` |
| Section title | 20 / 26 | 700 | `#333` |
| Product title (PDP H1) | 20 / ~28 | 700 | `#000` |
| Sub-section heading ("Key info") | 18 / 24 | 700 | `#181B1F` |
| Price | 18 / 18 | 700 | `#000`, or `#D82F15` when discounted |
| Body large / product card title | 16 / 24 | 400 | `#333` |
| Button label | 16 / 20 | 700 | — |
| Body (base) | 14 / 20 | 400 | `#000` |
| Emphasis line (discount code) | 14 / 18 | 700 | `#D82F15` |
| Breadcrumb | 13 / 19 | 400 | `#666` |
| Caption, flags, counters | 12 / 16 | 400 or 700 | — |

Base is 14px, which is smaller than most storefronts; it is what makes the layout feel dense. Product titles clamp to 3 lines.

---

## 4. Layout

- Container max-width `1440px` (some modules `1400px`), side padding 32px on desktop.
- Breakpoints: `480`, `768`, `992`, `1200`, `1400` px (Bootstrap-style, min/max pairs).
- Spacing sits on a 4px base: 4, 8, 12, 16, 20, 24, 32. Cards pad 16; sections pad 32 vertically.
- Home is a stack of full-width modules separated by whitespace and thin `#E0E0E0` rules: bento banner carousel → product carousel → category circles → chip row → more carousels → brand band → trust band → footer.
- Listing page: 2-column, left filter rail (~160px, checkboxes and text links with counts) + 3-up product grid at 1150px.
- Product page: 3-column, gallery (main image + 4-up thumbnail grid of 64px squares) / info / sticky buy box (320px, 1px `#CCC` border, 8px radius, 16px padding).

### Radius scale

| Value | Use |
|---|---|
| 4px | Small tags ("LIVE") |
| 6px | Small buttons, pagination cells |
| 8px | Default: cards, image tiles, buttons, inputs, flags (one corner pair) |
| 12px | Trust tiles, callouts |
| 16px | Hero bento slots, popovers |
| 24px / 9999px | Search field, pills, chips, quantity stepper, newsletter input |
| 50% | Category circles, carousel arrows, icon buttons |

---

## 5. Components

**Utility bar** — 48px, white. Left: gold promo pill (`#DDB777`, radius 24, 30px high, tag icon + text + chevron). Right: free-delivery note with truck icon, locale pill (`NL | EN | EUR`, globe icon, 1px border, radius 24), circular share button.

**Header** — 72px, `#458500`, the single shadow. Hamburger + white wordmark, search field (48px high, white, radius 24, 14px text, green magnifier on the right), account link (white, 700), basket icon with a white count badge. Sticks on scroll.

**Mega menu** — opens instantly below the header, full width, white, 1px `#E0E0E0` border, bottom corners 8px. Left rail 300px: top-level list at 16px with chevrons; active item in orange 700. Right: multi-column link lists, 14px bold group heading over 14px grey links.

**Buttons** — height 48 (32 for compact), radius 8, label 16/700 (18/400 on the main PDP button), padding 11–12px × 16–20px.

| Variant | Fill | Text | Border |
|---|---|---|---|
| Buy | `#F38A00` (or the orange gradient) | white | `#F38A00` |
| Primary | `#458500` | white | `#458500` |
| Outline green | transparent | `#458500` | 1px `#458500` |
| Outline neutral | white | `#333` | 1px `#CCC` |
| Link | none | `#1558A6`, underlined | — |

Hover darkens the fill one step; `.btn-link` hover goes `#004588` with underline.

**Pills and chips** — 48px high, radius 100px, padding 12×20, 16px text. Rest: white with 1px `#E0E0E0`. Selected: `#E5F8E6` fill, 1px `#2C7500` border, `#2C7500` 700 text. Smaller filter chips are 32px with 14px text.

**Product card** — white, radius 8, no border or shadow. Image tile `#F7F8F7`, radius 8, 16–20px padding, product shot centred on white-knocked-out background. Then, left-aligned in order: title (16/400 `#333`, 3 lines), star row + review count in link blue, optional sold-count in `#666`, discount-code line (14/700 red), price (18/700) followed by struck-through old price (14/400 `#666`) and per-serving price in parentheses. Flags sit on the tile's top-left: `#0A6B3C`, white 12/700, radius `8px 0`.

**Carousel** — horizontal track, 5 cards visible at 1150px, slides by page. Arrows are 40px white circles, 1px `#CCC`/`#E0E0E0` border, green chevron, vertically centred and overlapping the track edge. Hero banner has a pause/play + "1/2" counter in a `rgba(0,0,0,.5)` pill, bottom-right.

**Category circle** — 144px circle `#FAFAF8` holding a 64px green line icon; 16px label below, centred. On listing pages the same pattern is 120px with a product photo inside.

**Trust tile** — white, radius 12, padding 16, 80px high: 24px green line icon + 16px label, sitting on the `#E3EDE2` band.

**Quantity stepper** — 144×48 pill, 1px `#CCC`; 40px circular − / + buttons (disabled state `#F5F5F5` with `#CCC` glyph), 16/700 value centred.

**Variant tile** — ~100×69, radius 8, 1px `#999`; selected gets a 2px `#458500` border. Two lines: option name 12px, price 14/700.

**Inputs** — 48px high, white, 1px `#CCC`, radius 8 (pill in the footer newsletter), 14px text, 12–16px left padding.

**Pagination** — 48px square cells, 18/700; current page `#E5F8E6` fill with `#2C7500` text, radius 6.

**Empty state** — 104px circle `#F7F8F7` with a grey illustration, 24/700 title, 14px line, then outline + primary button side by side.

**Footer** — `#FAFAF8`. Four link columns: 20/700 heading over 14px `#181B1F` links at 24px row height. Below: app badges, QR, black social glyphs, newsletter pill input with a green circular arrow button, then 12px legal copy centred.

---

## 6. Iconography

Two systems coexist:

1. **SVG sprite (current)** — inline `<symbol id="icon-…">` definitions (126 on the home page) consumed with `<svg><use href="#icon-name"/></svg>`. ViewBox `0 0 24 24`. Glyphs are outline-style drawn as filled paths, so they recolour with `fill` / `currentColor`.
2. **Icon font (legacy)** — `iHerb-Font`, applied through `<i class="icon-…">` with the glyph in `::before`. Still used for carousel arrows and menu badges.

Style *(observed)*: single-weight outline, roughly 1.5–2px stroke at 24px, rounded joins and caps, no fills except status glyphs (check-circle, star). Geometric and friendly rather than sharp.

| Size | Use |
|---|---|
| 15–16px | Stars, inline info icons |
| 20px | Utility bar, inline with 14px text |
| 24px | Header actions, trust tiles, attribute rows |
| 40px | Icon inside a circular chip (certifications) |
| 64px | Category illustrations (delivered as images) |

Colour: `#458500` on light surfaces, white on the green header, `#333` for neutral actions, `#FAC627` for stars. Ratings use ten pre-built symbols, `stars_05` through `stars_50`, for half-star steps. Certification marks (vegan, gluten-free, non-GMO, etc.) are their own outline set in a 40px `#FAFAF8` circle.

Symbol names worth mirroring: `header_search`, `header_cart`, `header_signed-out`, `hamburgermenu-v2`, `caret-down`, `caret-right`, `arrow-right`, `back-arrow`, `x-close`, `circlecheck`, `circleexclamation`, `info`, `share`, `slant-heart`, `ccl-globe`, `ccl-location`, `shipping-truck-grey`, `iherbleaf`, `solid-star`.

---

## 7. Motion

Fast, quiet, opacity- and transform-only. Default easing is `ease-in-out`; newer modules use `cubic-bezier(0.4, 0, 0.2, 1)`.

### Durations

| Token | Value | Use |
|---|---|---|
| `instant` | 0.1s | Popover show/hide, tooltip opacity |
| `fast` | 0.15–0.2s | Background-colour hover, outline on focus, tile select |
| `base` | 0.25–0.3s | Fade + slide of panels, hover-revealed buy button (`opacity .25s ease-in-out`) |
| `slow` | 0.4–0.5s | Carousel track slide (`transform .5s`) |

### Transitions in use

```css
transition: background-color .15s ease-in-out;                     /* buttons, rows */
transition: opacity .25s ease-in-out;                              /* hover reveal */
transition: transform .3s ease-in-out, opacity .3s ease-in-out;    /* panels, toasts */
transition: opacity .3s cubic-bezier(.4,0,.2,1),
            transform .3s cubic-bezier(.4,0,.2,1);                 /* dialogs */
transition: outline .2s;                                           /* category circle focus */
transition: transform .5s;                                         /* carousel track */
```

### Keyframes

| Name | Definition | Use |
|---|---|---|
| `skeleton` | background `rgba(165,165,165,.1)` → `.3` → `.1`, looping | Loading placeholders (grey rounded bars in the buy box) |
| `rotateSpinner` | `rotate(0)` → `rotate(360deg)`, 1.2s linear infinite | Generic spinner |
| `spinning-leaf` | `rotateY(0)` → `rotateY(360deg)` | Branded leaf loader |
| `loading-move` | SVG `stroke-dasharray` / `dashoffset` sweep | Circular progress stroke |
| `falling1`–`falling4` | 2.4–3s `ease` infinite, staggered 0–0.8s delays | Falling-leaf decoration in a loader/empty state |
| `slideIn` / `slideOut` | `translateY(100%)` + opacity 0 → 0 / 1, 0.2s ease | Mobile bottom sheet |
| `xRSlideFrom` / `xLSlideFrom` (+ `Out`) | `translateX(±100%)` + opacity → 0 / 1 | Side drawers |
| `show` / `hide` | 0.1s ease | Popovers |
| `popout` | 0.2s ease | Small pop-in |

### Behaviour notes

- Mega menu opens with no transition.
- Hero banner autoplays and exposes a pause control; product carousels move only on arrow click.
- No parallax, scroll-triggered reveals, or hover lift on cards. Hover feedback is colour or underline only.
- Images load into skeleton or grey-tile placeholders, then appear without a fade.
- When rebuilding, add a `prefers-reduced-motion` rule that stops the hero autoplay and the falling-leaf loop; none was found in the readable stylesheets.

---

## 8. Do / Don't

Do
- Keep the canvas white and let `#F7F8F7` tiles frame product shots.
- Use orange only for the purchase action, one per view region.
- Use borders, not shadows, to separate surfaces.
- Keep copy at 14px base and prices at 18px bold.

Don't
- Introduce gradients beyond the buy button and photographic banners.
- Use green for discounts or red for anything but price reductions and errors.
- Round cards past 8px or square off pills.
- Add entrance animations or hover scaling.

---

## 9. Starter tokens

```css
:root {
  --green-600:#458500; --green-700:#376B00; --green-800:#254800;
  --green-text:#2C7500; --green-tint:#E5F8E6; --green-wash:#E3EDE2;
  --orange-500:#F38A00; --orange-600:#EF6C00; --orange-700:#B66700;
  --red-sale:#D82F15; --gold-promo:#DDB777; --star:#FAC627;

  --text-strong:#000; --text:#181B1F; --text-soft:#333; --text-muted:#666; --text-faint:#999;
  --link:#1976D2; --link-strong:#1558A6; --link-hover:#004588;

  --surface:#FFF; --surface-warm:#FAFAF8; --surface-tile:#F7F8F7; --surface-grey:#F5F5F5;
  --line:#CCC; --line-soft:#E0E0E0; --line-faint:#F0F0F0;

  --radius-xs:4px; --radius-sm:6px; --radius:8px; --radius-md:12px; --radius-lg:16px; --radius-pill:9999px;
  --shadow-header:0 2px 8px rgba(106,115,129,.12);

  --font-ui:"Lato","Droid Arabic Kufi","Noto Kufi Arabic",sans-serif;
  --font-promo:"Noto Sans",sans-serif;
  --fs-xs:12px; --fs-sm:13px; --fs-base:14px; --fs-md:16px; --fs-lg:18px; --fs-xl:20px; --fs-2xl:24px; --fs-3xl:32px;

  --dur-instant:.1s; --dur-fast:.15s; --dur-base:.3s; --dur-slow:.5s;
  --ease:ease-in-out; --ease-emph:cubic-bezier(.4,0,.2,1);

  --container:1440px; --gutter:32px;
}
```
