# المرحلة 4: أساس الواجهة (Foundation)

ما في تصميم بهالمرحلة. الألوان والخط والمكونات المرئية بتيجي بجلسة التصميم بعدها (`frontend-design` ← `DESIGN.md`).

## جدول الحالة

| # | الجلسة | الحالة |
|---|---|---|
| 4.1 | إعادة الهيكلة لـ Hybrid (نقل فقط) | ✅ |
| 4.2 | أدوات الجودة (ESLint + الحدود، Prettier، Husky، lint بالـ CI) | ✅ |
| 4.3 | `config/`: env.ts و site و constants و cache-tags | ✅ |
| 4.4 | `utils/` و ActionResult والأخطاء ورسائل Zod والمنطقة الزمنية | ✅ |
| 4.5 | App shell: next-intl والمسارات و Tailwind/shadcn و proxy وصفحات الأخطاء | ✅ |
| 4.6 | store_profile والـ cache tags و requireAdmin والصفحات القانونية ومعالجة الصور | ✅ |
| 4.7 | الأمان: headers و CSP و rate limit لـ Better Auth | ✅ |
| 4.8 | السلة (Zustand) و priceCart و react-hook-form + مراجعة التوثيق النهائية | ✅ |

### ليش عدّلت الترتيب المقترح (6 ← 8 جلسات)
- **4.3 الأصلية انقسمت لاتنين (4.3 + 4.4).** `env.ts` بيلمس كل ملف فيه `process.env` وبيلمس الـ CI، فإذا انكسر شي بدنا نعرف إنه من env لحاله. و ActionResult بيعدّل كل الـ actions الموجودة.
- **الـ routes (`i18n/routing.ts` و `createNavigation`) انتقلت لجلسة الـ shell (4.5)** لأنها بتحتاج next-intl مركّب. ونفس الشي `cn()`، لأنها بتنضاف مع shadcn و `components.json`.
- **4.5 الأصلية انقسمت (4.6 + 4.7).** الأمان فيه على الأغلب migration (جدول rate limit لـ Better Auth) بدها موافقتك على production، فخليناها جلسة لحالها حتى ما توقّف شغل الـ store_profile والصور.
- `cache-tags.ts` بينكتب بـ 4.3 (ملف نقي)، وبيُستخدم فعلياً بـ 4.6.

### قاعدة إنهاء كل جلسة
`pnpm typecheck` و `pnpm test:unit` و `pnpm lint` (من 4.2 وطالع) نظاف ← commit ← push ← CI أخضر ← تحديث جدول الحالة فوق.
من 4.5 وطالع كمان `pnpm build` محلياً.
أي migration: `test` أولاً، و production بس بعد موافقتك.

---

## خطوات يدوية (مجمّعة)

| متى | الخطوة |
|---|---|
| قبل 4.3 | تأكد إنه `R2_ACCOUNT_ID` بـ `.env.local` (وبـ Vercel إذا المشروع منشور) هو الـ ID لحاله (32 حرف hex)، مش رابط `https://...r2.cloudflarestorage.com`. الكود الحالي بيقبل الاتنين، و env.ts الجديد رح يقبل الـ ID بس |
| قبل 4.3 | تأكد إنه `NEXT_PUBLIC_SITE_URL` و `R2_PUBLIC_URL` على Vercel بيبلشوا بـ `https://` |
| 4.5 | افتح `http://localhost:3000` و `/admin` بالمتصفح وتأكد: `dir="rtl"`، صفحة 404 عربية، `/admin` بيحوّل لـ `/login?next=%2Fadmin` |
| 4.6 | `pnpm approve-builds` لـ `sharp` (pnpm 11 بيمنع build scripts، وفي `allowBuilds` بـ `pnpm-workspace.yaml`). أو وافق على التعديل اللي بقترحه عليه |
| 4.6 | جهّز نصوص الصفحات القانونية الحقيقية (KVKK، عقد البيع عن بعد، الإرجاع، الخصوصية). أنا بحط ملفات placeholder بس، والنص القانوني لازم يجي منك أو من محامي |
| 4.6 | قيم `store_profile` الحقيقية (الاسم، الهاتف، العنوان، ساعات العمل...) لأنه ما في UI بهالمرحلة. إما بتعطيني ياها وبتنحط بالـ seed كافتراضي، أو بتستنى لوحة الإعدادات |
| 4.7 | الموافقة على تطبيق migration جدول rate limit على production (`pnpm db:migrate`) |
| 4.7 | إضافة `BETTER_AUTH_TRUSTED_ORIGINS` لـ `.env.local` و Vercel (اختياري إذا الدومين الوحيد هو `BETTER_AUTH_URL`) |
| بعد النشر | افتح الموقع المنشور، شوف الـ console: ما في تحذيرات CSP (Report-Only). بعدها بتعطيني موافقة لتفعيل CSP الحقيقي |
| بعد النشر | بعد أول deploy: افحص جدول `rate_limit` وتأكد إنه الـ keys فيها IPs حقيقية مش `no-trusted-ip`. إذا انحط Cloudflare proxy قدّام Vercel، الـ IP بيصير بـ `cf-connecting-ip`، ولازم `advanced.ipAddress` يتعدّل |
| كل جلسة | راقب الـ CI على GitHub إذا ما كنت حاضر (ما بشغّل `test:int` محلياً وقت الـ CI شغّال) |

---

## 4.1 إعادة الهيكلة لـ Hybrid (نقل فقط) ✅

**الهدف:** نقل الملفات للهيكل الجديد بـ `git mv` بدون أي تغيير بالمنطق. الـ imports بس بتتعدّل.

**الهيكل المستهدف:**
```
src/
├── app/                 # routing فقط (page/layout/loading/error + api routes)
├── features/<domain>/   # catalog, cart, checkout, orders, payments, inventory, settings, auth
│   ├── server/          # "server-only" — المكان الوحيد (مع src/db و lib) اللي بيستورد @/db
│   ├── components/
│   └── schemas.ts       # Zod مشترك بين الفورم والسيرفر
├── components/{ui,layout}
├── lib/                 # بنية تحتية فيها side effects: auth, storage, telegram, turnstile
├── utils/               # دوال نقية (سيرفر + كلاينت)، بدون imports لـ lib أو db
├── config/
├── i18n/
└── db/                  # schema, index (Pool), seed, scripts
```

**النقل (`git mv`، والتست بيمشي مع ملفه):**

| من | إلى |
|---|---|
| `src/server/orders/{create-order,transition,expire}.ts` + `actions.ts` + اختباراتهم | `src/features/orders/server/` |
| `src/server/orders/{receipts,receipt-actions}.ts` + `receipts.int.test.ts` | `src/features/payments/server/` |
| `src/server/inventory/movements.ts` | `src/features/inventory/server/movements.ts` |
| `src/lib/settings.ts` (getSettings، getCurrentRate، DEFAULT_SETTINGS) | `src/features/settings/server/settings.ts` |
| `src/lib/validation/checkout.ts` | `src/features/checkout/schemas.ts` |
| `src/lib/validation/receipt.ts` | `src/features/payments/schemas.ts` |
| `src/lib/shipping.ts` + test | `src/features/checkout/shipping.ts` (نقي، مش server) |
| `src/lib/money.ts` + test | `src/utils/money.ts` |
| `src/lib/file-type.ts` + test | `src/utils/file-type.ts` |
| `src/lib/whatsapp.ts` | `src/utils/whatsapp.ts` |
| `src/server/notify/telegram.ts` | تقسيم ميكانيكي (قص/لصق بدون تغيير): `sendTelegram` ← `src/lib/telegram.ts`، و `notifyNewOrder`/`notifyReceiptUploaded` ← `src/features/orders/server/notify.ts` |
| `src/lib/{auth,storage,turnstile}.ts` | بيضلوا |
| `src/db/**`، `src/scripts/`، `src/test/` | بيضلوا |

**قرار `usdCentsToTry`:** بيضل بـ `schema.ts` بهالجلسة (ممنوع تغيير منطق). القاعدة: `@/db/schema` (تعريفات نقية: enums، أنواع، `usdCentsToTry`) مسموح من أي مكان، و `@/db` (الاتصال) ممنوع برا features/*/server و lib و db. `utils/money.ts` بيضل يعيد التصدير منه.

**تعديل:** `vitest.config.ts` (إذا لزم)، `CLAUDE.md` (قسم Project structure + قواعد الطبقات)، skills: `db-change` (مسار DEFAULT_SETTINGS)، `rtl-ui` (`@/utils/money`)، `admin-action` و `seo-page` (المسارات).
**مكتبات جديدة:** لا شي.
**معايير الإنهاء:**
- `git log --follow` بيبين تاريخ كل ملف منقول.
- ما في ملف تحت `src/server/` ولا `src/lib/validation/`.
- `grep -rn "@/db\"" src` بيطلع بس من features/*/server و lib و db و scripts و test.
- typecheck و test:unit نظاف، و CI أخضر (بيشغّل test:int).
**خطوات يدوية:** لا شي.

---

## 4.2 أدوات الجودة ✅

**الهدف:** lint و format ثابتين، والحدود بين الطبقات مفروضة بـ ESLint.

**الملفات (جديد):** `eslint.config.mjs`، `.prettierrc.json`، `.prettierignore`، `.husky/pre-commit`، `lint-staged` بـ `package.json`.
**تعديل:** `package.json` (scripts: `lint`, `lint:fix`, `format`, `format:check`, `prepare`)، `.github/workflows/ci.yml` (خطوة `pnpm lint` بعد typecheck وقبل test:unit)، `CLAUDE.md` (Commands + Stack).

**مكتبات جديدة (dev):** `eslint`، `eslint-config-next`، `eslint-config-prettier`، `prettier`، `prettier-plugin-tailwindcss`، `husky`، `lint-staged`.

**قواعد ESLint (flat config، Next 16 ما فيه `next lint` ← `eslint .`):**
- `no-restricted-imports` حسب المسار:
  - `@/db` و `@/db/index` ممنوعين إلا بـ `src/features/*/server/**`، `src/lib/**`، `src/db/**`، `src/scripts/**`، `src/test/**`، `**/*.int.test.ts`.
  - `src/utils/**`: ممنوع `@/lib/*`، `@/db`، `@/features/*`، `server-only`، `next/*`.
  - `src/features/<A>/components/**`: ممنوع `@/features/<B>/components/*` (القاعدة بتتولّد بـ loop على قائمة الـ domains). منطق السيرفر والـ schemas مسموح.
  - `src/app/**`: ممنوع `@/db` و `drizzle-orm`.
  - `src/lib/**`: ممنوع `@/features/*` — **بدون استثناءات**.

**فك اعتماد `lib/telegram.ts` على features (من 4.1):** `sendTelegram(chatId, text, buttonUrl?)` بياخد `chatId` كوسيط وما بيستورد `getSettings`. `features/orders/server/notify.ts` بيقرأ الإعدادات (`getSettings().telegram.chatId`) وبيمرّره. السلوك نفسه: إذا ما في token أو chatId ← ما بيبعت.
- `no-restricted-properties` على `process.env` (بيتفعّل بـ 4.3، بعد ما يصير في env.ts) إلا بـ `src/config/env.ts` و `src/db/load-env.ts`.
- قاعدة RTL: `no-restricted-syntax` على classNames فيها `ml-`/`mr-`/`pl-`/`pr-`/`left-`/`right-`/`text-left`... (نفس regex الـ rtl-ui).

**Prettier:** format لكل الـ repo بـ commit منفصل (`chore: prettier`) حتى ما يختلط بأي تغيير تاني. `prettier-plugin-tailwindcss` بيتضبط `tailwindStylesheet` تبعه بـ 4.5.

**Husky + lint-staged:** `eslint --fix` و `prettier --write` على الملفات المعدّلة بس. **ممنوع أي اختبار أو typecheck بالـ hook.**

**تأكيد:** `strict: true` و `@/*` موجودين بـ `tsconfig.json` (موجودين حالياً).

**⚠️ مخاطرة:** المشروع على TypeScript 7. إذا `typescript-eslint` (عبر eslint-config-next) ما بيدعم typed linting معه، منستخدم الـ config بدون type-aware rules. قواعد الحدود ما بتحتاج types.

**اللي صار فعلياً:**
- **TS7:** typescript-eslint رفض TS 7 (ما فيه JS API)، و pnpm overrides ما بتوصل للـ peer deps. الحل الرسمي (مدونة TS 7، "side by side"): `typescript` ← `npm:@typescript/typescript6` (الـ API لـ ESLint)، و `@typescript/native` ← `npm:typescript@7` (بيعطي `tsc`، فـ `pnpm typecheck` بيضل على 7).
- **ESLint 10** (الـ 9 صار EOL). `eslint-plugin-react/import/jsx-a11y` بيطلبوا ≤9 بالـ peer بس شغّالين (اتجرّب على .tsx).
- `pnpm-workspace.yaml`: `unrs-resolver: false` (الـ binary من optional deps).
- Prettier ما بيلمس `*.md` (padding الجداول) ولا الـ skills الخارجية (`neon*`، `frontend-design`).
- الـ CI: `paths-ignore: docs/**` بس.

**معايير الإنهاء:** `pnpm lint` نظيف، والـ hook بيشتغل على commit تجريبي، و import ممنوع تجريبي (مثلاً `@/db` من `utils/`) بيفشّل lint. خطوة lint بالـ CI خضرا.
**خطوات يدوية:** (اختياري) فعّل ESLint و Prettier بالـ editor.

---

## 4.3 `config/` ✅

**الهدف:** مصدر واحد لمتغيرات البيئة والثوابت التقنية.

**الملفات (جديد):**
- `src/config/env.ts`:
  - `serverEnv` و `clientEnv` منفصلين بـ Zod. الـ client بس `NEXT_PUBLIC_*`، وكل متغير مكتوب حرفياً (`process.env.NEXT_PUBLIC_SITE_URL`) حتى Next يعمله inline.
  - `R2_ACCOUNT_ID`: `/^[0-9a-f]{32}$/`. `R2_PUBLIC_URL` و `NEXT_PUBLIC_SITE_URL`: URL صالح بـ `https:`، و `http:` مسموح بس لـ `localhost`/`127.0.0.1`.
  - رسالة الخطأ: اسم المتغير والسبب، **بدون القيمة**.
  - التحقق lazy (getter بيتخزّن) حتى الاختبارات اللي ما بتحتاج كل المتغيرات ما تفشل. `instrumentation.ts` بيستورده بـ `register()` حتى التطبيق يفشل وقت الإقلاع برسالة واضحة (بيشتغل على Vercel و VPS).
  - بالـ test (`NODE_ENV=test` أو `VITEST`): `TELEGRAM_BOT_TOKEN`، `TURNSTILE_SECRET_KEY`، `NEXT_PUBLIC_TURNSTILE_SITE_KEY`، `R2_*`، `CRON_SECRET` optional. متغيرات الـ seed (`ADMIN_EMAIL`, `ADMIN_PASSWORD`) بـ schema منفصل للسكربتات.
  - `db/load-env.ts` بيضل يحمّل `.env.local` ويبدّل `DATABASE_URL` للـ test قبل env.ts (هو الاستثناء الوحيد التاني لـ `process.env`).
- `src/config/site.ts`: `locales = ["ar","tr","en"]`، `enabledLocales = ["ar"]`، `defaultLocale = "ar"`، `supportedCurrencies = ["TRY","USD"]`، `timeZone = "Europe/Istanbul"`. ممنوع اسم المتجر أو التواصل.
- `src/config/constants.ts`: `PAGE_SIZE = 24`، `ADMIN_PAGE_SIZE = 25`، وأمثالهم. الثوابت التجارية بتضل بالـ feature (مثلاً `RECEIPT_MAX_BYTES` بـ `features/payments`، `RATE_LIMIT` بـ orders). الأدوار والحالات من enums الـ schema، ما بتتكرر.
- `src/config/cache-tags.ts`: `tags.product(id)`, `tags.category(id)`, `tags.settings`, `tags.exchangeRate`, `tags.catalog`.
- `src/instrumentation.ts`.

**تعديل:** كل `process.env` الحالي ← `env.ts`: `db/index.ts`، `lib/storage.ts` (وشيل قبول الرابط الكامل بـ `R2_ACCOUNT_ID`)، `lib/turnstile.ts`، `lib/telegram.ts`، `features/orders/server/{actions,notify}.ts`، `app/api/cron/expire-orders/route.ts`، `db/seed/index.ts`، `scripts/r2-smoke.ts`. تفعيل قاعدة `process.env` بـ ESLint. `.env.example`. `CLAUDE.md` (قسم env.ts).
**الـ CI:** إذا بعد التحقق في متغير مطلوب بالـ int tests، بيعطيه الـ workflow قيمة وهمية غير سرية (مثلاً `CRON_SECRET: ci-dummy`) — ما في secrets جديدة.

**مكتبات جديدة:** لا شي.
**معايير الإنهاء:** unit tests لـ env.ts (R2_ACCOUNT_ID غلط، http على دومين حقيقي مرفوض، http على localhost مقبول، رسالة الخطأ ما فيها القيمة). `grep -rn "process.env" src` بيطلع بس env.ts و load-env.ts. CI أخضر.
**خطوات يدوية:** صحّح `R2_ACCOUNT_ID` إذا كان رابط، وتأكد من `https://` على Vercel (فوق).

**اللي صار فعلياً:**
- **التحقق lazy لكل متغير لحاله** (مش الـ object كله): `serverEnv.X` بيتحقق من X بس أول مرة وبيتخزّن. هيك الـ seed بالـ CI ما بيحتاج R2، والـ int tests بتحتاج `DATABASE_URL` بس. فما احتجنا قائمة "اختياري بالـ test" ولا قيم وهمية بالـ CI — `ci.yml` ما تغيّر. `assertServerEnv()`/`assertClientEnv()` بـ `instrumentation.ts` بيتحققوا من الكل وقت الإقلاع.
- `TELEGRAM_BOT_TOKEN` اختياري دايماً (بدونه ما في إشعارات، متل قبل). `CRON_SECRET` صار إجباري (≥16): قبل كان `Bearer undefined` بيمرق إذا المتغير فاضي. `BETTER_AUTH_SECRET` ≥32 وبينمرّر مع `baseURL` صريح لـ `betterAuth()`.
- استثناء تالت لـ `process.env`: `db/scripts/target-test.ts` (بيحط `DB_TARGET=test` قبل load-env). `test-setup.int.ts` صار يستورده بدل ما يكتب على `process.env`.
- `R2_PUBLIC_URL` و `NEXT_PUBLIC_SITE_URL` و `BETTER_AUTH_URL` بينشال منهم الـ `/` الأخير بالتحقق.
- `pnpm r2:smoke` نجح مع الـ endpoint الجديد.

---

## 4.4 `utils/` و ActionResult والأخطاء ✅

**الهدف:** دوال نقية مختبرة، وشكل موحّد لنتيجة كل action، ورسائل أخطاء عربية.

**الملفات (جديد) بـ `src/utils/`:**
- `format.ts`: `formatTry`, `formatUsdCents` (بينتقلوا من `money.ts`)، `formatDate`, `formatDateTime`, `formatRelative`. كلها `"ar-u-nu-latn"` و `timeZone` من `site.ts` صريح بكل دالة. `money.ts` بيضل للحساب بس.
- `arabic.ts`: `normalizeArabic` (أ/إ/آ←ا، ة←ه، ى←ي، إزالة التشكيل والتطويل)، `slugifyArabic`.
- `truncate.ts`.
- `query-string.ts`: `buildQueryString(params)` بيشيل القيم الفاضية وبيرتّب المفاتيح.
- `action-result.ts`: `ActionResult<T> = { ok: true; data: T } | { ok: false; code; message?; fieldErrors?; details? }` و `toActionResult(error)`:
  - `OrderError` / `TransitionError` / `ReceiptError` ← الكود تبعهم، `ZodError` ← `INVALID_INPUT` + `fieldErrors`، أي شي تاني ← `UNKNOWN` (بـ `console.error` بالسيرفر، بدون الرسالة الأصلية للزبون).
  - **إضافة `details?`** على الشكل المقترح: الواجهة بتحتاج `OUT_OF_STOCK.details.outOfStock` لتحدّث السلة. بيتعبّى بس للأخطاء المعروفة.
- `src/i18n/zod.ts`: `z.config(z.locales.ar())` — **Zod 4.6.5 المركّب فيه `ar` مدمج** (`zod/v4/locales/ar`). بيتستورد كـ side effect من كل `schemas.ts`. الرسائل الخاصة (`invalid_phone`، `invalid_postal_code`) بتضل مفاتيح، والواجهة بتترجمها من `messages/ar.json` (`validation.*`).
- `messages/ar.json`: `errors.<CODE>` لكل كود، و `validation.*`.

**تعديل:**
- **تنظيف `schema.ts`:** `usdCentsToTry` بينتقل لـ `utils/money.ts` (مع اختباره، بدون تغيير بالمنطق)، و `ORDER_TRANSITIONS` و `INITIAL_STATUS` لـ `features/orders/` (مثلاً `features/orders/status.ts`، نقي مش server لأن الواجهة بتحتاجه). الهدف: `schema.ts` فيه تعريفات الجداول والأنواع بس، و `utils/` ما بتستورد من `@/db` (ولا `@/db/schema`) نهائياً. بعدها: قاعدة ESLint تبع `utils/` بتمنع `@/db/*` كلها، وقاعدة الطبقات بـ `CLAUDE.md` و قسم Money (`usdCentsToTry` من `utils/money`) بيتحدّثوا.
- أكواد الأخطاء بتصير arrays ثابتة (`ORDER_ERROR_CODES = [...] as const` والـ type منها) بـ orders و transition و receipts — حتى الاختبار يقدر يعدّها runtime.
- `createOrderAction` و `uploadReceiptAction` ← `ActionResult` + `toActionResult`.
- `checkoutSchema`: تصدير `CheckoutFormInput = z.input<...>` و `CheckoutInput = z.output<...>`.
- **المنطقة الزمنية (L):** `features/orders/server/notify.ts` ← `formatDateTime` بدل `toLocaleString`. فحص باقي الكود (حالياً ما في غيرها، والحسابات بـ `expire.ts` و `receipts.ts` absolute وما بتحتاج تعديل).
- `CLAUDE.md` (ActionResult، المنطقة الزمنية، utils)، skill `admin-action` (النمط الجديد).

**ترتيب الـ action بالـ skill (تعديل على المقترح):** `requireAdmin()` ← Zod ← منطق ← revalidate ← ActionResult. الصلاحية **قبل** Zod (مش بعده) حتى غير الأدمن ما يعرف شو الحقول المطلوبة، وهيك الـ skill الحالي.

**مكتبات جديدة:** لا شي.
**اختبارات unit:** format (طلب الساعة 00:30 بإسطنبول = 21:30 UTC اليوم اللي قبل ← بيطلع بيوم إسطنبول، وأرقام لاتينية)، arabic، truncate، query-string (نفس النتيجة مهما كان ترتيب المفاتيح)، action-result (كل نوع خطأ + UNKNOWN ما بيسرّب)، **errors-coverage** (بيفشل إذا في كود بدون `errors.<CODE>` بـ ar.json).
**معايير الإنهاء:** كل ما سبق أخضر + CI.
**خطوات يدوية:** لا شي.

**اللي صار فعلياً:**
- **`AppError` بـ `utils/app-error.ts`:** `OrderError`/`TransitionError`/`ReceiptError` بيورثوا منه، و `toActionResult` بيعرفهم بـ `instanceof AppError` — لأنه `utils/` ممنوع تستورد `features/*`.
- **الأكواد بملفات نقية** `features/orders/errors.ts` (orders + transition) و `features/payments/errors.ts` (receipts + أكواد الملف من `utils/file-type`)، مش جوا ملفات server: استيراد `create-order.ts` بيحمّل `@/db` اللي بيقرأ `DATABASE_URL`، وخطوة unit بالـ CI ما فيها. `COMMON_ERROR_CODES` (`INVALID_INPUT`, `BOT_CHECK_FAILED`, `UNKNOWN`) بـ `utils/action-result.ts`.
- `ActionResult<T, C>`: الـ action بيحدد اتحاد أكواده. النجاح صار `{ ok: true, data }` (قبل كانت الحقول مسطّحة)، وفشل Zod صار `fieldErrors` بالمسار (`customer.phone`) بدل `details` — ما كان في مستهلكين بالواجهة.
- `normalizeArabic` كمان بيحوّل الأرقام الهندية للاتينية. `slugifyArabic` ما بيطبّع الحروف (ة بتضل ة).
- `buildQueryString` بيرجّع `""` أو `"?..."`.
- `schema.ts` صار جداول وأنواع بس؛ `pnpm db:generate` ← "No schema changes".
- errors-coverage بيتأكد كمان إنه ما في مفاتيح `errors.*` زيادة، وإنه كل `invalid_*` بالـ schemas إلها `validation.*`.

---

## 4.5 App shell ✅

**الهدف:** هيكل التطبيق شغّال بالعربي RTL بدون أي تصميم.

**مكتبات جديدة:** `next-intl`، `tailwindcss@4`، `@tailwindcss/postcss`، وما بيضيفه `shadcn init` (`clsx`، `tailwind-merge`، `class-variance-authority`، `tw-animate-css`، `lucide-react`).

**الملفات (جديد):**
- `src/i18n/routing.ts`: `defineRouting` بـ `locales: enabledLocales` (ar بس حالياً)، `defaultLocale: "ar"`، `localePrefix: "as-needed"`، و `pathnames` عربية وجاهزة للتركي (`"/products/[slug]": { ar: "/منتجات/[slug]", tr: "/urunler/[slug]" }`, cart، checkout، order، account، الصفحات القانونية).
- `src/i18n/navigation.ts`: `createNavigation(routing)` ← `Link`, `redirect`, `useRouter`, `usePathname`, `getPathname`. **ممنوع href نصي لمسار داخلي** (قاعدة ESLint: `next/link` و `next/navigation` redirect ممنوعين برا `i18n/navigation.ts`).
- `src/i18n/request.ts`: `getRequestConfig` ← الرسائل + `timeZone` من site.ts + `now` (منع hydration mismatch).
- `src/proxy.ts`: middleware تبع next-intl + تحويل سريع لـ `/admin` لصفحة الدخول إذا ما في cookie جلسة (`getSessionCookie` من Better Auth). **مش للأمان** — الأمان بالـ DAL (`requireAdmin`).
- `src/app/[locale]/layout.tsx`: `lang` و `dir` من اللغة، `NextIntlClientProvider`، و `generateStaticParams` للغات.
- `src/app/[locale]/{loading,error,not-found}.tsx`، `src/app/global-error.tsx`، `src/app/[locale]/[...rest]/page.tsx` (لـ notFound). نصوص من messages، و `error` ما بيعرض تفاصيل الخطأ (بس زر "حاول مرة تانية").
- `src/app/globals.css`: Tailwind v4 + tokens محايدة مؤقتاً (grays)، والخط `var(--font-arabic)` بـ fallback لـ system-ui لحد جلسة التصميم.
- `components.json` (shadcn) بـ `aliases.utils = "@/utils/cn"`، و `src/utils/cn.ts`.
- `src/components/layout/` فاضي حالياً (README سطر).

**تعديل:** `next.config.ts` (plugin تبع next-intl)، `.prettierrc.json` (`tailwindStylesheet`)، `CLAUDE.md`:
- قواعد الواجهة: `next/dynamic` بـ `ssr: false` للمكونات الثقيلة باللوحة (SheetJS، محرر الصور، charts)، `Suspense` لأجزاء الصفحة البطيئة، `notFound()` للمنتج المحذوف/المؤرشف مقابل 200 + `OutOfStock` لغير المتوفر.
- قاعدة الروابط (Link من `@/i18n/navigation` فقط).
- skill `seo-page`: `getPathname` للـ canonical والـ sitemap، `@/utils/arabic`.

**معايير الإنهاء:** `pnpm build` ناجح، `/` بيرجع `<html lang="ar" dir="rtl">`، مسار غلط ← 404 عربي، `/admin` بدون جلسة ← تحويل. grep الاتجاهات فاضي.
**خطوات يدوية:** فتح المتصفح والتأكد (فوق).

**اللي صار فعلياً:**
- **المسارات (تعديل منك):** عربي بس لصفحات الـ SEO — `/منتجات/[slug]`، التصنيفات (`/[category]`، الـ slug عربي)، والقانونية (`/سياسة-الخصوصية`، `/الإرجاع-والاستبدال`، `/عقد-البيع-عن-بعد`، `/حماية-البيانات-kvkk`). صفحات الوظائف ASCII بكل اللغات: `/cart`، `/checkout`، `/order/[token]`، `/account`، `/login` — noindex، ورابط تتبع الطلب بينبعت بالواتساب/تيليجرام والمسار المشفّر (%D8%B7…) مريب. قيم `tr` مكتوبة بـ `routing.ts` (النوع `Partial` فبتمرق بدون ما `tr` يكون مفعّل). `localeDetection: false`.
- **`initLocale(params)`** بـ `src/i18n/locale.ts`: `hasLocale` (غلط ← 404) + `setRequestLocale`. كل page/layout/generateMetadata بيبلش فيها.
- **ما في `loading.tsx` بمستوى `[locale]`:** (1) كـ server component بدون params بيخلّي next-intl يقرأ `headers()` ← كل الصفحات صارت ƒ؛ (2) حتى كـ client، الـ Suspense بيبلّش الـ stream بـ 200 قبل `notFound()` ← soft 404. شلناه، والقاعدة بـ CLAUDE.md.
- **404 بـ Next 16.4:** الـ status 404 + `noindex` صح، بس الـ HTML من السيرفر shell (`<html id="__next_error__">`) والكلاينت بيرسم `not-found.tsx` من الـ RSC payload. جرّبت: layout فاضي، بدون proxy، `not-found` بـ segment أعمق، root layout pass-through — نفس الشي، فهو سلوك الـ framework. بالمتصفح: عربي، RTL، 404.
- `messages` typed عبر `src/i18n/app-config.d.ts` (`AppConfig`): مفتاح غلط ← typecheck بيفشل.
- `proxy.ts`: `getSessionCookie` من `better-auth/cookies` (كوكي بس، بدون DB)، `next` فيه المسار + الـ query، وبيحافظ على prefix اللغة (`/tr/admin` ← `/tr/login`). التحقق من `next` ضد open redirect بجلسة صفحة الدخول.
- `/login` صفحة placeholder (عنوان + noindex) حتى التحويل ما يوصل على 404. ما في صفحة `/admin` لسا (4.6 مع `requireAdmin`).
- **shadcn:** `components.json` بالإيد (`rtl: true` مدعوم بالـ schema، `utils: "@/utils/cn"`) بدون `shadcn init`. ما في مكونات لسا.
- **ESLint:** `restrict()` بيضيف `next/link` و `redirect/permanentRedirect/useRouter/usePathname` من `next/navigation` لكل block، و block أساسي لكل `src/` (بيغطي features/*/server و lib). جرّبت ملف مؤقت ← 3 أخطاء متل المتوقع.
- **CI (تعديل منك):** `pnpm build` بعد lint، مع `DATABASE_URL` وهمي (`db/index.ts` بيقرأه وقت تحميل `/api/cron` بجمع بيانات الصفحات؛ ما في اتصال). ما في secret جديد.
- `next build` عدّل `tsconfig.json` (`jsx: react-jsx`، `esModuleInterop`، `allowJs`، `.next/types`) — إجباري من Next، انقبل.
- `next dev` بيكتب `AGENTS.md` ← `agentRules: false` بـ `next.config.ts`. مسار وثائق Next المحلية (`node_modules/next/dist/docs/`) صار بـ CLAUDE.md.
- `pnpm-workspace.yaml`: `@parcel/watcher` و `@swc/core` (من next-intl) ← `false` (binaries من optional deps).

---

## 4.6 store_profile والـ cache و requireAdmin والصور ✅

**الهدف:** بيانات المتجر الديناميكية من الإعدادات، كاش بـ tags، ومعالجة صور المنتجات.

**قرار الكاش:** بنضل على نموذج ISR الحالي (`generateStaticParams` + `revalidate` حسب `seo-page`)، فـ **بدون `cacheComponents`** بهالمرحلة. قراءات الإعدادات بـ `unstable_cache` مع tags من `cache-tags.ts`. بـ Next 16: بالـ server actions منستخدم `updateTag(tag)` (read-your-writes فوري)، و `revalidateTag(tag, "max")` برا الـ actions. بتأكد من الـ API من وثائق Next 16 ببداية الجلسة.

**الملفات:**
- تعديل `schema.ts` (`StoreSettings` بس — نوع TypeScript، **مش migration**، الإعدادات jsonb): مفتاح `store_profile`:
  `name: LocalizedText, phone, whatsapp, email, address: LocalizedText, mapUrl?, workingHours: LocalizedText, social: { instagram?, facebook?, tiktok? }, footerText: LocalizedText, logoKey?`
  (بالـ `db-change` skill. `store_whatsapp` الحالي بيضل لحد ما نقرر ندمجه — ما منغيّر مفاتيح موجودة).
- `features/settings/server/settings.ts`: `DEFAULT_SETTINGS.store_profile`، و `getStoreProfile()` بكاش tag `settings`.
- `features/settings/schemas.ts`: `storeProfileSchema`.
- `features/settings/server/actions.ts`: `updateStoreProfileAction` (requireAdmin ← Zod ← كتابة مع `updatedBy` ← `updateTag("settings")` ← ActionResult). بدون UI.
- `features/auth/server/guard.ts`: `requireAdmin()` و `getSession()` (الـ DAL).
- الـ seed: بيضيف `store_profile` إذا مش موجود (الـ `onConflictDoNothing` الحالي بيحقق هالشي — ما بيكتب فوق تعديلات الأدمن).
- `content/legal/ar/{kvkk,distance-sales,returns,privacy}.md` (placeholders) + `features/settings/server/legal.ts` (قراءة الملف). مكتبة عرض Markdown قرار مؤجل لجلسة الصفحات الثابتة.
- `features/catalog/server/images.ts`: `processProductImage(file, productId)`: magic bytes (`utils/file-type`) ← sharp `.rotate()` (حسب EXIF) ← بدون metadata (بيشيل كل الـ EXIF و GPS) ← `resize(1600,1600,{fit:"inside",withoutEnlargement:true})` ← `webp({quality:80})` ← R2 العام `products/<productId>/<uuid>.webp` ← يرجّع `{ storageKey, width, height }` لـ `product_images`.
- `next.config.ts`: `images.remotePatterns` من `R2_PUBLIC_URL`.
- `pnpm-workspace.yaml`: `allowBuilds: { sharp: true }`.

**مكتبات جديدة:** `sharp`.
**اختبارات:** unit لمعالجة الصور (صورة 4000px ← 1600، صورة EXIF orientation=6 ← الأبعاد مقلوبة صح وما في EXIF/GPS بالناتج، ملف نصي ← خطأ، مع storage وهمي عبر `setStorage`). integration: `updateStoreProfileAction` (غير الأدمن مرفوض، الكتابة صح، `updatedBy` = admin.id)، والـ seed ما بيكتب فوق قيمة معدّلة.
**توثيق:** `CLAUDE.md` (store_profile، الكاش والـ tags، الصفحات القانونية)، skills `admin-action` (guard path، updateTag)، `seo-page` (tags بدل paths حيث يناسب، `LocalBusiness` من `getStoreProfile`).
**معايير الإنهاء:** الاختبارات + build + CI.
**خطوات يدوية:** `sharp` build approval، النصوص القانونية، قيم store_profile (فوق).
**مؤجل:** ضغط صور إشعار الحوالة بالمتصفح قبل الرفع ← جلسة واجهة صفحة الطلب.

**اللي صار فعلياً:**
- **`requireAdmin` / `requireAdminPage` (تعديل منك):** بيرفضوا `banned = true` حتى لو `role = admin`. الفحص النقي `isActiveAdmin` بـ `features/auth/roles.ts` (unit)، لأنه استيراد `guard.ts` بيحمّل `@/db`. بدون جلسة: الـ action ← `UNAUTHORIZED`، الصفحة ← `/login?next=/admin`؛ مش أدمن أو محظور: `FORBIDDEN` / `notFound()`. `AuthError` بـ `features/auth/errors.ts`.
- **`requireAdmin()` جوا الـ `try`** بالـ action (مش قبله متل ما كان بالـ skill): هيك `AuthError` بيرجع `ActionResult` بدل exception. الـ skill اتعدّل.
- `app/[locale]/(admin)/admin/{layout,page}.tsx`: الـ layout بيستدعي `requireAdminPage()` (ƒ)، والصفحة placeholder. جرّبت بـ `next start`: كوكي وهمي بيعدّي الـ proxy وبيتحوّل لـ `/login` من الـ guard.
- `store_profile`: نوع `StoreProfile` بـ `schema.ts` (`db:generate` ← No schema changes)، الافتراضي فاضي. `getStoreProfile` = `unstable_cache` بـ tag `settings`. `updateStoreProfileAction` ← `updateTag(tags.settings)`. الهاتف والواتساب E.164 (`phoneSchema` من checkout)، الروابط https بس (`invalid_https_url`)، والحقول الفاضية ← `undefined`.
- **الـ seed:** خطوة الإعدادات صارت `seedSettings(executor)` (مُصدّرة) حتى ينختبر إنه ما بيكتب فوق التعديل.
- **integration test:** جلسة وهمية بـ `vi.mock("@/lib/auth")`، و `next-intl/server` و `@/i18n/navigation` mocked (next-intl ما بيتحمّل برا Next — `next/navigation` بدون `.js`). الكتابة حقيقية على `test`، وبيرجّع قيمة `store_profile` الأصلية بالآخر.
- **الصور:** `PRODUCT_IMAGE_MAX_BYTES = 4MB` (تعديل منك) بـ `features/catalog/constants.ts` (نقي للواجهة). أكواد `IMAGE_EMPTY/TOO_LARGE/TYPE_NOT_ALLOWED/INVALID` (الأخير لملف header صح ومحتوى تالف). sharp 0.35 بيجي prebuilt (`@img/*`)، و `allowBuilds: sharp: true` للـ fallback.
- **`remotePatterns` (تعديل منك):** `optionalServerEnv("R2_PUBLIC_URL")` (غايب ← undefined، غلط ← خطأ) + `r2RemotePatterns()` النقي بـ `config/images.ts`. ما في `process.env` برا env.ts.
- **القانونية (تعديل منك):** `outputFileTracingIncludes: { "/*": ["./content/legal/**/*"] }`. صفحاتها رح تنولّد static وقت الـ build (`getLegalDoc` بيقرأ بـ fs)، فتعديل النص = deploy. المفتاح بيضيق لما تنعمل الصفحات.
- `<body suppressHydrationWarning>` بـ `[locale]/layout.tsx` بس (تعديل منك — إضافات المتصفح).
- **الـ CI:** layout `/admin` بيستورد `lib/auth.ts` اللي بيقرأ `BETTER_AUTH_SECRET`/`URL` وقت التحميل ← الـ build فشل بجمع بيانات الصفحات. الحل متل `DATABASE_URL` بـ 4.5: قيم وهمية غير سرية بخطوة الـ build. جرّبت build محلي بدون `.env.local` (بدون R2 كمان) ← نجح.

---

## 4.7 الأمان ✅

**الهدف:** headers أمان، CSP، وحماية تسجيل الدخول.

**الملفات:**
- `next.config.ts` `headers()`: `Strict-Transport-Security` (بالإنتاج)، `X-Content-Type-Options: nosniff`، `Referrer-Policy: strict-origin-when-cross-origin`، `Permissions-Policy` (camera/microphone/geolocation off)، و `frame-ancestors 'none'` ضمن الـ CSP.
- `src/config/csp.ts`: بنّاء CSP ثابت **بدون nonce** (الـ nonce بيجبر كل الصفحات dynamic وبيكسر الـ ISR):
  `default-src 'self'`، `script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com` (inline لازم لـ Next بدون nonce)، `frame-src https://challenges.cloudflare.com`، `img-src 'self' data: blob: <R2_PUBLIC_URL host>`، `connect-src 'self' https://challenges.cloudflare.com`، `style-src 'self' 'unsafe-inline'`، `frame-ancestors 'none'`، `base-uri 'self'`، `form-action 'self'`، `object-src 'none'`.
  `Content-Security-Policy-Report-Only` افتراضياً، وبيتحوّل لـ `Content-Security-Policy` بمتغير `CSP_ENFORCE=true` (بـ env.ts) بعد ما نتأكد بالإنتاج.
- `src/lib/auth.ts`: `rateLimit: { enabled: true, storage: "database", customRules: { "/sign-in/email": { window: 60, max: 5 }, "/sign-up/email": {...} } }`، `trustedOrigins` من `BETTER_AUTH_TRUSTED_ORIGINS` (env.ts، optional، comma list)، و `advanced.useSecureCookies` بالإنتاج. Better Auth الافتراضي `httpOnly` و `SameSite=Lax` — بنثبته باختبار.
- `schema.ts` + migration لجدول `rateLimit` (بالـ `db-change` skill: `test` أولاً، production بموافقتك).

**مكتبات جديدة:** لا شي.
**اختبارات:** unit لبنّاء الـ CSP (فيه host الـ R2، ما فيه nonce، Report-Only افتراضياً). integration: 6 محاولات دخول غلط ← الأخيرة 429؛ وكوكي الجلسة فيها `HttpOnly` و `SameSite=Lax`.
**توثيق:** `CLAUDE.md` (قسم الأمان: قرار CSP بدون nonce وسببه، خطة التفعيل، rate limit).
**معايير الإنهاء:** `pnpm build` + `curl -I localhost:3000` بيبين الـ headers، الاختبارات، CI.
**خطوات يدوية:** موافقة migration الـ production، `BETTER_AUTH_TRUSTED_ORIGINS`، وبعد النشر: فحص console ثم موافقة تفعيل الـ CSP.

**اللي صار فعلياً:**
- **الـ rate limit (Better Auth 1.7.7):** بيشتغل بس عبر `auth.handler` (`/api/auth/*`)، مش `auth.api.*` — فالـ seed ما بيتأثر، والاختبار بيمرق من الـ handler. `enabled: true` صريح (الافتراضي production بس). `/sign-in/email` **5 بـ 10 دقايق** (تعديل منك، بدل 5 بالدقيقة) و `/sign-up/email` 5 بـ 10 دقايق.
- **الـ IP:** Better Auth بيقبل `x-forwarded-for` بس إذا قيمة وحدة؛ سلسلة ← bucket مشترك `no-trusted-ip` للكل. Vercel بيكتب فوقه (قيمة وحدة)؛ على VPS: nginx `X-Forwarded-For $remote_addr`. مكتوب بـ CLAUDE.md (Security) مع فحص الجدول بعد أول deploy.
- جدول `rate_limit` (`id`, `key` unique, `count`, `last_request` bigint ms) — migration `0003` فيها `CREATE TABLE` بس. Better Auth بيحذف الصفوف القديمة لحاله.
- `useSecureCookies` مربوط بـ `BETTER_AUTH_URL` https (مش `NODE_ENV`). `next.config.ts` صار function بـ `phase` (dev ← `'unsafe-eval'` للـ React dev، وبدون HSTS) — بدون `process.env`.
- `BETTER_AUTH_TRUSTED_ORIGINS` (`originList`: comma list من `siteUrl`) و `CSP_ENFORCE` (`booleanFlag`) اختياريين بـ env.ts.
- HSTS `max-age=31536000` بدون `includeSubDomains`/`preload` (محافظ). `img-src` فيه الـ origin تبع R2 بس (بدون path).
- زيادة: `poweredByHeader: false` (بيشيل `X-Powered-By: Next.js`). `curl -I` على `next start` بيبين كل الـ headers، والصفحات العامة لسا ●.
- الـ CI: خطوة `test:int` صار فيها `BETTER_AUTH_URL` (الـ secret من خطوة الـ seed).

---

## 4.8 السلة و priceCart و react-hook-form ✅

**الهدف:** سلة بالكلاينت آمنة من الـ hydration، وتسعير السلة من السيرفر بنفس منطق الطلب.

**مكتبات جديدة:** `zustand`، `react-hook-form`، `@hookform/resolvers` (كلهم لجدول الـ Stack).

**الملفات:**
- `features/cart/store.ts`: store واحد. بيخزّن `{ variantId, quantity }[]` بس (ممنوع سعر أو اسم). `persist` بـ `skipHydration: true`، و `createJSONStorage` (localStorage).
- `features/cart/hooks.ts`: `useCartHydrated()` (rehydrate بـ `useEffect` مرة وحدة)، و selectors (`useCartCount`, `useCartItems`) مع `useShallow` للقيم المتعددة.
- `features/cart/components/cart-badge.tsx`: ما بيرسم شي قبل الـ hydration (بدون تصميم).
- **استخراج منطق التسعير (بدون نسخ):** `features/orders/server/pricing.ts` → `loadPricedLines(executor, merged, { lock })`: القراءة (مع `FOR UPDATE` مرتّب بالـ id إذا `lock`)، التحقق من التوفر، والتقريب لكل قطعة. `createOrder` بيستدعيه بـ `lock: true` جوا الـ transaction، و priceCart بـ `lock: false`. **الاختبار أولاً:** `create-order.int.test.ts` لازم يضل أخضر قبل وبعد.
- `features/cart/server/price-cart.ts` + `actions.ts`: `priceCartAction(items)` ← Zod ← `ActionResult<{ lines, subtotalTry, unavailable, reduced: { variantId, requested, available }[] }>`.
- `features/cart/schemas.ts`: `cartItemsSchema` (مشترك مع checkoutSchema.items).
- skill جديدة `.claude/skills/client-state/SKILL.md` (أو قسم بـ rtl-ui): قواعد Zustand (selectors دايماً، useShallow، skipHydration)، react-hook-form + `zodResolver` + نفس schema الـ action مع `z.input`/`z.output`، وعرض `fieldErrors` من ActionResult.
- لا store للـ auth — الجلسة من Better Auth بس.

**اختبارات:** Vitest unit للـ cart store (إضافة، دمج نفس المتغير، حد الكمية 20، حذف، persist ما فيه غير variantId و quantity) — بيئة node مع storage بالذاكرة، بدون jsdom. integration لـ priceCart (أسعار بالليرة مطابقة لـ createOrder بنفس سعر الصرف، متغير مؤرشف ← unavailable، كمية أكبر من المتاح ← reduced).
**توثيق نهائي (M):** مراجعة `CLAUDE.md` كامل (الهيكل، قواعد الـ DAL، ActionResult، env.ts، المنطقة الزمنية، store_profile، CSP، السلة، الـ Stack) و skills (`admin-action`, `seo-page`, `db-change`, `rtl-ui`) إنها متسقة مع الكود.
**معايير الإنهاء:** الاختبارات + build + CI، وجدول الحالة كله ✅.
**خطوات يدوية:** لا شي.

**اللي صار فعلياً:**
- **`pricing.ts`:** `loadPricedLines(executor, merged, { rate, lock })` ما بيرمي — بيرجّع `{ lines, unavailable, outOfStock }`، و `createOrder` بيرمي `PRODUCT_UNAVAILABLE`/`OUT_OF_STOCK` متل قبل. `mergeItems()` مشترك كمان. `create-order.int.test.ts` أخضر قبل وبعد بدون أي تعديل عليه.
- **priceCart بيرجّع الدولار كمان (تعديل منك):** `unitPriceUsdCents` و `lineUsdCents` لكل سطر و `subtotalUsdCents` — للعرض بس، الطلب بالليرة. اختبار التطابق مع `createOrder` بيقارن الليرة والدولار مع `order_items` و `subtotalTry` (بأسعار بكسور حتى التقريب لكل قطعة يبان).
- **`reduced`:** السطر بيتسعّر بالكمية المتاحة؛ المتاح 0 ← بـ `reduced` بس مش بـ `lines`. `NO_EXCHANGE_RATE` ← نفس كود الطلبات (ما في أكواد جديدة).
- **`priceCartAction`** بدون Turnstile ولا جلسة (قراءة فقط، أسعار عامة).
- **الـ store:** `createCartStore(getStorage)` (factory بـ `zustand/vanilla`) حتى الاختبار يحقن storage بالذاكرة، و `cartStore` بـ `() => window.localStorage` (بالسيرفر `window` مش موجود ← `createJSONStorage` بيتجاهله). `merge` بالـ persist بيمرّر عبر `sanitizeItems` (localStorage بيقدر الزبون يعدّله). `add` بيرجّع `false` إذا السلة مليانة (50 بند). `applyReduced(reduced, unavailable)` للمزامنة.
- **`useCartHydrated`:** `useSyncExternalStore` (`false` بالسيرفر وبأول render) + `useEffect` بيعمل `rehydrate()` مرة وحدة بالتطبيق.
- `CART_MAX_*` بـ `features/cart/constants.ts` (بدون zod — الـ store بالمتصفح)، و `cartItemsSchema` صار هو `checkoutSchema.items`.
- `cart-badge.tsx` مش مركّب بأي صفحة لسا (الهيدر بجلسة التصميم). `cart.badgeLabel` بـ ICU plural عربي (6 فئات).
- skill جديدة `client-state`. مراجعة التوثيق: `CLAUDE.md` (Stack، skills، قسم Cart بالـ Business rules، الهيكل — صار يميّز الـ planned، أوامر `test:unit`/`test:int`)، و `rtl-ui` (grep بيشمل `src/features`، فئات الجمع)، و `admin-action`/`seo-page` (روابط لـ `client-state`). المسارات والدوال المذكورة بالـ skills اتأكدت إنها موجودة.
- **ملاحظة من المراجعة:** `app/api/auth/[...all]/route.ts` مش موجود — بدونه تسجيل الدخول والـ rate limit تبع Better Auth (4.7) ما بيشتغلوا بالمتصفح. انضاف للمؤجل.

---

## مراجعة شاملة بعد المرحلة (2026-11-17)

مراجعة كل الكود مقابل `CLAUDE.md` والـ skills. اللي انصلّح:
- **أدمن محظور كان بيقدر يراجع إشعار حوالة:** `assertAdmin` بـ `receipts.ts` كان بيفحص `role` بس. صار `isActiveAdmin` (role + مش banned) متل `requireAdmin`. اختبار integration جديد (فشل قبل الإصلاح).
- **`revalidatePath` ما بيشتغل مع next-intl بالشكل الموثّق:** الـ proxy بيعمل rewrite للمسار الداخلي مع اللغة (`/ar/products/x`)، و `revalidatePath("/products/x")` ما بيطابق شي (وثائق Next: "Using revalidatePath with rewrites"). انضاف `src/i18n/revalidate.ts` (`revalidateLocalePath`، `revalidateAllPages`) + قاعدة ESLint بتمنع `revalidatePath` برا هالملف. `uploadReceiptAction` والـ skills (`seo-page` §6، `admin-action`) اتعدّلوا.
- `errors.test.ts` صار يفحص كل `features/*/schemas.ts` (كانت قائمة يدوية من 3 ملفات).
- تعليق `schema.ts`: `/track/<token>` ← `/order/<token>` (تعليق بس، ما في migration).
- **قواعد موجودة بالكود وما كانت موثّقة** انضافت لـ `CLAUDE.md`: حد الطلبات (5 للهاتف و 10 للـ IP بالساعة)، `cancelReason` إلزامي، `paymentStatus` لتأكيد طلب الواتساب، `restock: false` للمرتجع، `salesCount` (المسلَّم بس)، `bodySizeLimit: 5mb` للـ server actions، و `drizzle.config.ts` كقارئ تاني لـ `process.env`.

## مهام وقرارات مؤجلة (برا المرحلة 4)
- **مسارات ناقصة بـ `routing.ts` (جلسة الكتالوج):** الـ `seo-page` skill بيذكر صفحة الماركة و `SearchAction` (بحث)، وما إلهم pathname لسا. قرار: `/brands/[slug]` و `/search` (ومترجمين أو ASCII؟) + إضافتهم لـ `RESERVED_SLUGS`.
- **`revalidateLocalePath` مع slug عربي (جلسة الكتالوج):** لازم ينجرّب على أول صفحة ISR حقيقية (`next build && next start`) — المسار ممكن يتخزّن مشفّر. ما في صفحة ISR بـ slug لسا لنجرّب عليها.
- **الروابط المطلقة المبنية بالإيد:** `createOrderAction` (`/order/<token>`) و `notify.ts` (`/admin/orders/<id>`) بيركّبوا الرابط نص. شغّال اليوم (مسارات ASCII واللغة الافتراضية بدون prefix)؛ لما تنعمل الصفحات و `/admin/orders/[id]` ينضاف لـ `routing.ts` ← `getPathname`.
- **`README.md`:** ما في. خطوات التشغيل من الصفر (env ← `db:migrate` ← `db:seed` ← `dev`) موجودة بس بـ `.env.example` و `CLAUDE.md`. بينكتب إذا طلبته.
- **slugs محجوزة للتصنيفات (جلسة الكتالوج):** `/[category]` بمستوى الجذر، فـ slug تصنيف ممكن يتعارض مع مسار ثابت. قائمة `RESERVED_SLUGS` مبنية من `routing.pathnames` (أول segment لكل لغة: `منتجات`، `cart`، `checkout`، `order`، `account`، `login`، القانونية...) + `admin` + `api` + أسماء Next (`_next`)، وبترفض بالـ Zod عند إنشاء أو تعديل تصنيف (كود خطأ + `errors.<CODE>`). مع اختبار بيفشل إذا انضاف pathname جديد وما انحجز.
- **nuqs** لحالة الفلاتر بالـ URL: قرار بجلسة الكتالوج (مقابل `buildQueryString` + `searchParams` يدوي).
- **عرض العملة (جلسة الكتالوج):** TRY افتراضي لزوار تركيا و USD للباقي، مع إمكانية التبديل. الصفحات static، فالسعرين بينحطوا بالصفحة، والكلاينت بيعرض المختار. التفضيل بكوكي (مش zustand)، والافتراضي بيحطه `proxy.ts` من دولة الزائر (header الاستضافة). الدفع والطلب دايماً بالليرة، ولازم يكون واضح للزبون بالـ checkout. (`priceCart` بيرجّع الدولار من 4.8.)
- **`app/api/auth/[...all]/route.ts` (جلسة الـ auth / صفحة الدخول):** الـ handler تبع Better Auth (`toNextJsHandler(auth)`) لسا مش موجود — لازم قبل أي تسجيل دخول من المتصفح، وهو اللي بيفعّل الـ rate limit تبع 4.7.
- **ضغط صور إشعار الحوالة بالمتصفح** قبل الرفع (أقصى بُعد ~2000px، تحت حد الـ 4MB): جلسة واجهة صفحة الطلب. السيرفر بيتحقق بس (magic bytes + الحجم).
- **تصغير صور المنتجات بالمتصفح قبل الرفع (أقصى بُعد ~2000px)، وsharp بيعمل المعالجة النهائية:** جلسة لوحة المنتجات. حد السيرفر 4MB (`PRODUCT_IMAGE_MAX_BYTES`) لأنه Vercel بيرفض أي request فوق ~4.5MB.
- **صفحات القانونية:** عند إنشائها (جلسة الصفحات الثابتة) ضيّق مفتاح `outputFileTracingIncludes` من `"/*"` لمساراتها.
- **تفعيل CSP الحقيقي:** بعد فحص الإنتاج وموافقتك.
- **rate limit لمسارات استعادة كلمة السر** (`/request-password-reset`) لما تنفعّل: جلسة الـ auth. (افتراضي Better Auth 3 بالدقيقة؛ بنقرر قاعدة صريحة بـ `customRules`.)
- **مكتبة عرض Markdown** للصفحات القانونية: جلسة الصفحات الثابتة (مكتبة جديدة ← موافقة).
- **UI لإعدادات store_profile:** جلسة لوحة الإعدادات.
- **الهوية البصرية** (الألوان، الخط `--font-arabic`، المكونات): جلسة التصميم ← `DESIGN.md`.
- **`cacheComponents` / `"use cache"`:** إعادة تقييم لاحقاً إذا صار بديل ISR مناسب.
- **دمج `store_whatsapp` بـ `store_profile.whatsapp`:** بدها migration بيانات للإعدادات، لاحقاً.

## ملاحظات الجلسة
_(بتنكتب هون إذا جلسة طوّلت قبل ما تخلص)_
