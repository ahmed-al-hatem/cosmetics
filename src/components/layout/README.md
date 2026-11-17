هيكل المتجر (DESIGN.md §4)، مركّب بـ `app/[locale]/(store)/layout.tsx`:

- `site-header.tsx` — شريط الشحن (`shipping-strip.tsx`) + الشريط الأخضر (الاسم، `header-nav.tsx` على سطح المكتب، السلة مع `CartBadge`).
- `bottom-tabs.tsx` — التبويبات السفلية (موبايل)، مخفية بصفحات `PATHS_WITHOUT_TABS`.
- `site-footer.tsx` — من `getStoreProfile()`؛ الحقول الفاضية ما بتنعرض.
- `nav-items.ts` — التبويبات ومساراتها (مصدر واحد للهيدر والشريط السفلي).

مكونات الحالات المشتركة بـ `src/components/states` (banner، empty state، toast).
