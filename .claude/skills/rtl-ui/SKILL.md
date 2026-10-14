---
name: rtl-ui
description: Use before writing or reviewing any UI component, page or layout in this store (storefront or admin). Covers Arabic RTL rules, bidi handling for phones/IBAN/prices, Arabic typography, and the review checklist every UI change must pass.
---

# واجهة عربية RTL — قواعد المتجر

الواجهة عربية افتراضياً، `dir="rtl"` على `<html>` من `next-intl` حسب اللغة. كل مكون لازم يشتغل صح بالاتجاهين لأن التركي جاي لاحقاً.

## 1. الاتجاهات: logical properties فقط

| ممنوع | استخدم |
|---|---|
| `ml-* mr-*` | `ms-* me-*` |
| `pl-* pr-*` | `ps-* pe-*` |
| `left-* right-*` | `start-* end-*` |
| `text-left text-right` | `text-start text-end` |
| `border-l border-r` | `border-s border-e` |
| `rounded-l-* rounded-r-*` | `rounded-s-* rounded-e-*` |
| `space-x-*` مع `flex-row-reverse` | `gap-*` |

قبل ما تخلص، شغّل:
```bash
grep -rnE '\b(ml|mr|pl|pr|left|right)-[0-9a-z\[]|text-(left|right)|border-(l|r)\b|rounded-(l|r|tl|tr|bl|br)-' src/components src/app src/features
```
لازم يرجع فاضي (إلا لو في سبب موثّق بتعليق). `pnpm lint` بيمسك أغلبها كمان (`no-restricted-syntax` على الـ classNames).

## 2. الأيقونات
- أيقونات الاتجاه (سهم، chevron، "التالي"، "رجوع") لازم تنعكس: `className="rtl:-scale-x-100"`.
- أيقونات مش اتجاهية (سلة، قلب، بحث، واتساب، علامة صح) **ما بتنعكس**.

## 3. نص لاتيني داخل نص عربي (bidi)
هاي القيم دايماً لازم تنعرض بـ `dir="ltr"` وإلا بتتقلب أو بتتلخبط علامة `+`:
- أرقام الهاتف: `<span dir="ltr">+90 532 123 45 67</span>`
- IBAN، رقم الشحنة، SKU، الباركود، رقم الطلب مع `#`
- الإيميل والروابط
- حقول الإدخال لهالقيم: `<Input dir="ltr" inputMode="tel" />` (والـ placeholder كمان LTR)

عناوين تركية (Mahalle, Sokak) بحقل نص عادي: `dir="auto"`.

## 4. الأرقام والأسعار
- استخدم `formatTry` و `formatUsdCents` و `formatDate`/`formatDateTime`/`formatRelative` من `@/utils/format` فقط (توقيت إسطنبول وأرقام لاتينية) — ممنوع تنسيق يدوي أو `toLocaleString`.
- الأرقام لاتينية (123) مش هندية (١٢٣) — هالشي مضبوط بالـ formatter.
- السعر قبل الخصم: `<s className="text-muted-foreground">` جنب السعر الحالي، وما يلتف لسطر جديد (`whitespace-nowrap`).

## 5. الخط والطباعة
- الخط العربي محمّل عبر `next/font` (متغير CSS `--font-arabic`)، ممنوع `<link>` لـ Google Fonts.
- ارتفاع السطر للعربي أكبر: `leading-relaxed` للنصوص، و `leading-snug` للعناوين.
- ممنوع `uppercase` و `tracking-wide` على نص عربي (بيكسر وصل الحروف).
- ممنوع `italic` للعربي.

## 6. النصوص
- كل نص بالواجهة من `messages/ar.json` عبر `useTranslations` / `getTranslations`. ممنوع نص عربي hardcoded.
- مفاتيح الترجمة بالإنجليزي ومقسمة حسب الصفحة: `checkout.address.province`.
- الجمع بالعربي (منتج / منتجان / منتجات): استخدم ICU plural بـ next-intl، مش شرط يدوي. العربي إله 6 فئات: `=0`/`zero`، `one`، `two`، `few` (3–10)، `many` (11–99)، `other` — مثال: `cart.badgeLabel`.

## 7. Mobile-first
- اكتب للموبايل أولاً، وبعدين `md:` و `lg:`.
- أهداف اللمس ≥ 44px (`min-h-11`).
- زر الإضافة للسلة والدفع ثابت أسفل الشاشة على الموبايل بصفحة المنتج والسلة.
- الجداول باللوحة: على الموبايل بتتحول لكروت، مش scroll أفقي.

## 8. Checklist قبل ما تقول "خلصت"
- [ ] grep الاتجاهات فاضي
- [ ] جرّبت الصفحة بـ `dir="ltr"` مؤقتاً — ما في شي انكسر
- [ ] أرقام الهاتف و IBAN بـ `dir="ltr"`
- [ ] ما في نص hardcoded
- [ ] عرض 375px: ما في scroll أفقي
- [ ] `pnpm typecheck` نظيف
