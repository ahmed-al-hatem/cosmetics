<div align="center">

# SAM Kozmetik — متجر إلكتروني لمستحضرات التجميل

متجر إلكتروني لمحل مستحضرات تجميل فعلي في تركيا: منتجات التجميل، والمنتجات الطبية والصيدلانية، والأعشاب والمكملات الغذائية (~500 منتج).
**عربي افتراضياً (RTL)، يبدأ تصميمه من الموبايل، ومحركات البحث (SEO) فيه أساس لا إضافة.**

[![CI](https://github.com/ahmed-al-hatem/cosmetics/actions/workflows/ci.yml/badge.svg)](https://github.com/ahmed-al-hatem/cosmetics/actions/workflows/ci.yml)
![Next.js](https://img.shields.io/badge/Next.js-16-black?logo=next.js)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?logo=tailwindcss&logoColor=white)
![Postgres](https://img.shields.io/badge/Neon-Postgres-00E599?logo=postgresql&logoColor=white)

🌐 **الموقع:** [sam-kozmetik.vercel.app](https://sam-kozmetik.vercel.app)

</div>

---

## المحتويات

- [نظرة عامة](#نظرة-عامة)
- [المزايا](#المزايا)
- [التقنيات](#التقنيات)
- [البنية المعمارية](#البنية-المعمارية)
- [هيكل المشروع](#هيكل-المشروع)
- [البدء محلياً](#البدء-محلياً)
- [متغيرات البيئة](#متغيرات-البيئة)
- [الأوامر](#الأوامر)
- [قاعدة البيانات](#قاعدة-البيانات)
- [الاختبارات و CI](#الاختبارات-و-ci)
- [قواعد العمل الأساسية](#قواعد-العمل-الأساسية)
- [الأمان](#الأمان)
- [النشر](#النشر)
- [التوثيق](#التوثيق)

---

## نظرة عامة

| | |
|---|---|
| **الزبائن** | أغلبهم عرب مقيمون في تركيا |
| **اللغات** | العربية (افتراضية، بدون بادئة في الرابط) — التركية والإنجليزية جاهزتان في البنية |
| **العملة** | الأسعار تُدخل بالدولار (سنت)، والدفع دائماً بالليرة التركية (عدد صحيح)؛ يستطيع الزائر عرض الأسعار بالدولار |
| **طرق الدفع** | حوالة بنكية (مع رفع الإيصال)، طلب عبر واتساب، الدفع عند الاستلام (معطّل افتراضياً) |
| **الإدارة** | لوحة تحكم لمديرين اثنين بصلاحيات متساوية، وكل تغيير يُسجَّل باسم من قام به |
| **التشغيل** | بسيط عمداً: بلا POS، بلا ربط محاسبي، بلا Redis |

## المزايا

### 🛍️ واجهة المتجر

- **الكتالوج:** تصنيفات بمستويين، ماركات، منتجات بأحجام (variants)، منتجات مميزة ومرتبطة، والأكثر مبيعاً.
- **روابط عربية** للصفحات المهمة لمحركات البحث (`/عناية-بالبشرة/سيروم`، `/منتجات/<slug>`، `/ماركات/<slug>`)، وروابط ASCII للصفحات الوظيفية (`/cart`، `/checkout`، `/order/<token>`).
- **فلترة وترتيب وترقيم** في الرابط (`nuqs`) مع بقاء الصفحات ثابتة (SSG/ISR).
- **بحث عربي ذكي** (`pg_trgm`) يتجاهل التشكيل وفروق الكتابة («مرطب للبشره» يجد «مُرطِّب للبشرة»)، ويبحث بالاسم العربي للماركة.
- **السلة** في المتصفح (`variantId + quantity` فقط) وتسعيرها دائماً من الخادم بنفس منطق إنشاء الطلب.
- **إتمام الطلب كضيف** برقم الهاتف، مع حساب الشحن حسب الولاية، وكشف تغيّر السعر قبل التأكيد، وحماية Turnstile.
- **صفحة الطلب** `/order/<token>` بلا تسجيل دخول: الحالة، العد التنازلي لمهلة الدفع، رفع إيصال الحوالة (مضغوط في المتصفح).
- **تتبّع الطلب** برقم الطلب + الهاتف، مع حد للمحاولات.
- **حساب الزبون:** تسجيل، استعادة كلمة المرور بالبريد، الطلبات السابقة، دفتر عناوين.
- **مبدّل العملة ₺ / $** للعرض فقط، دون أن تتحول أي صفحة إلى ديناميكية.
- **صفحات المحتوى:** الصفحات القانونية (الخصوصية، الإرجاع، البيع عن بعد، KVKK) وصفحات حرة يكتبها المالك بـ Markdown.
- **SEO:** بيانات منظمة JSON-LD (`Product`، `BreadcrumbList`، `Organization`، `LocalBusiness`، `WebSite`)، `sitemap.xml`، `robots.txt`، روابط canonical، وصفحة 404 حقيقية.

### 🧑‍💼 لوحة التحكم (`/admin`)

- **نظرة عامة:** المبيعات والطلبات حسب الفترة (يوم/أسبوع/شهر) مع المقارنة، مخطط يومي، الأكثر مبيعاً، وما يحتاج إجراء.
- **الطلبات:** قائمة بالتبويبات والبحث والفلاتر، صفحة الطلب، الانتقالات المسموحة فقط، مراجعة الإيصالات، تمديد مهلة الدفع، والتصدير إلى Excel.
- **المنتجات:** نموذج كامل (مسودة / نشر) مع رفع الصور ومعالجتها (WebP، حذف EXIF)، أحجام، مخزون، تاريخ انتهاء، ومساعد ذكاء اصطناعي لكتابة الوصف.
- **الاستيراد من Excel:** فحص أولي دون كتابة، ثم استيراد في معاملة واحدة، مع ملف أخطاء.
- **التصنيفات والماركات:** ترتيب، أرشفة، صور وشعارات.
- **المخزون:** ملخص، إضافة/خصم يدوي بسبب وملاحظة، دفعات قريبة الانتهاء، وسجل الحركات.
- **الإعدادات:** بيانات المتجر، سعر الصرف، طرق الدفع ومهل الحجز، الحسابات البنكية، البانر الرئيسي (بجدولة ومعاينة حية)، مناطق وأسعار الشحن، إشعارات تيليجرام، إعدادات الذكاء الاصطناعي، وحسابات المديرين.

### 🔔 الإشعارات والمهام الخلفية

- **تيليجرام:** طلب جديد، إيصال مرفوع، مخزون منخفض، حجز يقترب من الانتهاء.
- **Cron:** `GET /api/cron/expire-orders` كل 15 دقيقة يلغي الطلبات غير المدفوعة بعد انتهاء المهلة ويحرّر الحجز.

## التقنيات

| الطبقة | الأداة |
|---|---|
| إطار العمل | **Next.js 16** (App Router) + **TypeScript strict** — Server Components و Server Actions |
| الواجهة | **Tailwind CSS v4** + **shadcn/ui** (خصائص منطقية فقط: `ms-` `pe-` `start-`…) — الهوية في [`DESIGN.md`](DESIGN.md) |
| الترجمة | **next-intl** (`ar` افتراضي، `tr` و `en` لاحقاً) |
| قاعدة البيانات | **Neon Postgres** (eu-central-1) عبر **Drizzle ORM** و `neon-serverless` (Pool/WebSocket للمعاملات) |
| المصادقة | **Better Auth** + Admin plugin |
| التحقق | **Zod** (رسائل عربية) |
| الحالة | **Zustand** (السلة فقط)، **nuqs** (فلاتر الرابط)، **react-hook-form** |
| التخزين | **Cloudflare R2** — حاوية عامة للصور وأخرى خاصة لإيصالات الحوالات (روابط موقّعة لـ 5 دقائق) |
| الصور | **sharp** |
| الحماية من البوتات | **Cloudflare Turnstile** |
| البريد | **Resend** REST API (استعادة كلمة المرور) |
| الإشعارات | **Telegram Bot API** |
| الذكاء الاصطناعي | أي API متوافق مع OpenAI Chat Completions (Gemini في الإنتاج) |
| Excel | **exceljs** (على الخادم فقط) |
| الاستضافة | **Vercel** (fra1) — والكود يعمل أيضاً على VPS عادي |

## البنية المعمارية

```mermaid
flowchart LR
    U[الزبون / المدير] -->|HTTPS| P[proxy.ts<br/>next-intl + عملة]
    P --> S[صفحات المتجر<br/>SSG / ISR]
    P --> A[لوحة التحكم<br/>requireAdminPage]
    S --> SA[Server Actions<br/>Zod + ActionResult]
    A --> SA
    SA --> F[features/*/server<br/>منطق الأعمال]
    F --> DB[(Neon Postgres<br/>Drizzle)]
    F --> R2[(Cloudflare R2)]
    F --> TG[Telegram]
    F --> RS[Resend]
    F --> AI[AI API]
    CRON[Scheduler] -->|Bearer CRON_SECRET| C[/api/cron/expire-orders/]
    C --> F
```

**مبادئ أساسية:**

- **طبقات مفروضة بـ ESLint:** `app/` للتوجيه فقط، `utils/` دوال نقية، `lib/` بنية تحتية لا تستورد `features/`، ومنطق الأعمال في `features/<domain>/server`.
- **كل Server Action** تعيد `ActionResult<T, Codes>` موحّداً، والأخطاء المعروفة ترث `AppError` ولكل رمز ترجمة في `messages/ar.json`.
- **الصفحات العامة ثابتة (●)** وتُحدَّث عند تعديلات اللوحة عبر `updateTag` و `revalidateLocalePath`.
- **المال والمخزون** داخل معاملات بأقفال صفوف (`FOR UPDATE`) مرتبة لتجنب الـ deadlock.

## هيكل المشروع

```text
src/
├── app/
│   ├── [locale]/
│   │   ├── (store)/          # واجهة المتجر: الرئيسية، التصنيفات، المنتج، السلة، الدفع، الطلب، الحساب…
│   │   └── (admin)/admin/    # لوحة التحكم: الطلبات، المنتجات، المخزون، الإعدادات، الصفحات…
│   ├── api/auth/[...all]/    # Better Auth
│   ├── api/cron/expire-orders/
│   ├── sitemap.ts · robots.ts
├── features/<domain>/        # catalog, cart, checkout, orders, payments, inventory, settings, auth, content…
│   ├── server/               # منطق الأعمال + server actions
│   ├── components/
│   └── schemas.ts            # Zod مشتركة بين النموذج والخادم
├── components/               # ui (shadcn) · layout · states · admin · seo · price · promo
├── lib/                      # auth, storage, telegram, turnstile, email, ai, spreadsheet
├── utils/                    # دوال نقية: money, format, arabic, currency…
├── config/                   # env.ts, csp.ts, cache-tags, site
├── i18n/                     # routing, navigation, revalidate
├── db/                       # schema.ts, index.ts, seed/, scripts/
└── proxy.ts                  # next-intl + حماية /admin (تجربة مستخدم، لا أمان)
messages/ar.json              # كل نصوص الواجهة
drizzle/                      # ملفات الـ migrations
content/legal/ar/             # النص الأول للصفحات القانونية (seed)
docs/                         # الموجز، خارطة الطريق، التصميم، الإطلاق
```

## البدء محلياً

### المتطلبات

- **Node.js 24**
- **pnpm 11**
- مشروع **Neon** بفرعين: `production` و `test`
- حساب **Cloudflare** (R2 + Turnstile)

### الخطوات

```bash
# 1. استنساخ المستودع وتثبيت الحزم
git clone https://github.com/ahmed-al-hatem/cosmetics.git
cd cosmetics
pnpm install

# 2. إعداد متغيرات البيئة
cp .env.example .env.local
# ثم املأ القيم (انظر القسم التالي)

# 3. تجهيز قاعدة بيانات الاختبار (migrations + seed)
pnpm db:test:reset

# 4. التشغيل
pnpm dev
```

افتح [http://localhost:3000](http://localhost:3000)، ولوحة التحكم على `/admin` بحساب المدير من `ADMIN_EMAIL` / `ADMIN_PASSWORD`.

> **ملاحظة:** محلياً استخدم مفاتيح Turnstile التجريبية من Cloudflare، و `DATABASE_URL` يُفضّل أن يشير لفرع `test` أثناء التطوير.

## متغيرات البيئة

كل المتغيرات تُقرأ وتُتحقق في [`src/config/env.ts`](src/config/env.ts) فقط، والتطبيق يرفض الإقلاع عند الإنتاج إذا كان أي متغير ناقصاً أو غير صالح (مع ذكر اسمه دون قيمته). القائمة الكاملة مع الشرح في [`.env.example`](.env.example).

| المتغير | إلزامي | الوصف |
|---|:-:|---|
| `DATABASE_URL` | ✅ | فرع `production` في Neon (pooled) |
| `DATABASE_URL_TEST` | للاختبارات | فرع `test` |
| `BETTER_AUTH_SECRET` · `BETTER_AUTH_URL` | ✅ | سر المصادقة (32 حرفاً على الأقل) ورابط الموقع |
| `BETTER_AUTH_TRUSTED_ORIGINS` | — | نطاقات إضافية مفصولة بفواصل |
| `ADMIN_EMAIL` · `ADMIN_PASSWORD` | للـ seed | أول حساب مدير |
| `NEXT_PUBLIC_SITE_URL` | ✅ | الرابط العام للموقع |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` · `TURNSTILE_SECRET_KEY` | ✅ | Cloudflare Turnstile |
| `R2_ACCOUNT_ID` · `R2_ACCESS_KEY_ID` · `R2_SECRET_ACCESS_KEY` | ✅ | Cloudflare R2 |
| `R2_PUBLIC_BUCKET` · `R2_PRIVATE_BUCKET` · `R2_PUBLIC_URL` | ✅ | الحاويتان العامة والخاصة |
| `CRON_SECRET` | ✅ | حماية مسار الـ cron |
| `TELEGRAM_BOT_TOKEN` | — | إشعارات المتجر |
| `RESEND_API_KEY` · `EMAIL_FROM` | — | بريد استعادة كلمة المرور (معاً أو لا شيء) |
| `AI_API_KEY` · `AI_BASE_URL` · `AI_MODEL` · `AI_FALLBACK_MODEL` · `AI_REASONING_EFFORT` | — | احتياط لإعدادات الذكاء الاصطناعي في اللوحة |
| `CSP_ENFORCE` | — | `true` لتفعيل CSP فعلياً بدل Report-Only |

> ⚠️ لا ترفع أبداً ملفات `.env*.local` إلى المستودع.

## الأوامر

| الأمر | الوظيفة |
|---|---|
| `pnpm dev` | خادم التطوير |
| `pnpm build` · `pnpm start` | البناء والتشغيل للإنتاج |
| `pnpm typecheck` | فحص الأنواع (TypeScript 7) |
| `pnpm lint` · `pnpm lint:fix` | ESLint (يفرض الطبقات وقواعد RTL) |
| `pnpm format` · `pnpm format:check` | Prettier |
| `pnpm test` | كل الاختبارات |
| `pnpm test:unit` | اختبارات الوحدة (بلا قاعدة بيانات) |
| `pnpm test:int` | اختبارات التكامل على فرع `test` في Neon |
| `pnpm db:generate` | توليد migration من `schema.ts` |
| `pnpm db:migrate` | تطبيق الـ migrations (**على الإنتاج بعد الموافقة فقط**) |
| `pnpm db:seed` | البيانات الأساسية: الولايات والمناطق، الإعدادات، المدير، الصفحات القانونية |
| `pnpm db:seed:pages` | الصفحات القانونية فقط |
| `pnpm db:test:reset` | إعادة تهيئة فرع `test` |
| `pnpm r2:smoke` | اختبار حقيقي لـ R2 (رفع ← قراءة ← حذف) |
| `pnpm launch:ready` | فحص جاهزية الإطلاق (قاعدة الإنتاج للقراءة فقط + النصوص القانونية) |
| `pnpm launch:site <url>` | فحص الموقع المنشور: الترويسات، sitemap، الـ 404، حماية `/admin` والـ cron |

## قاعدة البيانات

- **المخطط:** مصدر واحد للحقيقة في [`src/db/schema.ts`](src/db/schema.ts)، والـ migrations في [`drizzle/`](drizzle).
- **الفروع في Neon:**

  | الفرع | المتغير | الاستخدام |
  |---|---|---|
  | `production` (الافتراضي) | `DATABASE_URL` | المتجر الحي |
  | `test` | `DATABASE_URL_TEST` | اختبارات التكامل والتجارب |

- **أي تغيير في المخطط:** يُطبّق على `test` أولاً، ولا يُطبّق على `production` إلا بعد موافقة المالك. لا تُعدَّل migration قديمة أبداً.
- **المنطق الحساس** (الطلبات، المخزون، المال) يُختبر على قاعدة حقيقية لا على mocks، لأنها تخفي حالات التسابق.

## الاختبارات و CI

- `*.test.ts` — اختبارات وحدة سريعة بلا قاعدة بيانات.
- `*.int.test.ts` — اختبارات تكامل على فرع `test` (تعمل بالتسلسل).
- **منطق المال والمخزون:** الاختبار يُكتب أولاً.

**خط CI** ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) على كل push إلى `main`:

```text
typecheck → lint → test:unit → db:test:reset → build → test:int
```

يحتاج سر GitHub باسم `DATABASE_URL_TEST`. خطاف Husky قبل الـ commit يشغّل `eslint --fix` و `prettier --write` على الملفات المضافة فقط.

## قواعد العمل الأساسية

<details>
<summary><b>💰 المال</b></summary>

- الأسعار تُخزَّن بالدولار **سنتاً (عدد صحيح)** — لا أعداد عشرية لأي مبلغ.
- الليرة **عدد صحيح دائماً**، والتحويل عبر `usdCentsToTry()` (تقريب للأعلى) **لكل وحدة** ثم الضرب بالكمية.
- سعر الصرف الفعّال = آخر صف في `exchange_rates`، ويُنسخ إلى الطلب لحظة إنشائه.
- العميل يرسل `variantId + quantity` فقط؛ الخادم يحسب كل شيء.

</details>

<details>
<summary><b>📦 المخزون</b></summary>

- أي تغيير في `stockOnHand` أو `stockReserved` يمر عبر `features/inventory/server/movements.ts` فقط، ويكتب صفاً في `stock_movements` في نفس المعاملة.
- المتاح = `stockOnHand − stockReserved`.

| الحدث | المتوفر | المحجوز | نوع الحركة |
|---|:-:|:-:|---|
| إنشاء طلب | 0 | +الكمية | `order_reserved` |
| إلغاء قبل الشحن | 0 | −الكمية | `order_released` |
| الشحن | −الكمية | −الكمية | `order_shipped` |
| الإرجاع | +الكمية | 0 | `order_returned` |

</details>

<details>
<summary><b>🧾 الطلبات</b></summary>

- الانتقالات المسموحة في `ORDER_TRANSITIONS`، وأي انتقال آخر مرفوض على الخادم، وكل تغيير حالة يُسجَّل في `order_status_history`.
- الحوالة وواتساب ← `awaiting_payment`، والدفع عند الاستلام ← `new`.
- مهلة الحجز من الإعدادات (افتراضياً 48 ساعة)، والـ cron يلغي المتأخر **إلا** إذا كان الإيصال مرفوعاً بانتظار المراجعة.
- الشحن يتطلب اسم شركة الشحن ورقم التتبع، والإلغاء يتطلب سبباً.
- حد مضاد للإزعاج: 5 طلبات لكل هاتف و 10 لكل IP في الساعة، و `idempotencyKey` يمنع تكرار الطلب.

</details>

<details>
<summary><b>⚖️ الامتثال</b></summary>

- موافقة إلزامية على عقد البيع عن بعد ونموذج المعلومات المسبقة و KVKK (`termsAcceptedAt`، `kvkkAcceptedAt`).
- لا ادعاءات علاجية أو طبية في نصوص الواجهة، ونصوص الذكاء الاصطناعي تُفحص قبل العرض.

</details>

## الأمان

- **ترويسات أمان** على كل المسارات من [`src/config/csp.ts`](src/config/csp.ts): CSP ثابت (مفعّل في الإنتاج)، HSTS، `nosniff`، `Referrer-Policy`، `Permissions-Policy`.
- **الأدوار تُفحص على الخادم** في كل صفحة وإجراء إداري (`requireAdminPage` / `requireAdmin`)؛ `proxy.ts` للتجربة فقط.
- **حد للطلبات** في Better Auth مخزّن في قاعدة البيانات (5 محاولات دخول/تسجيل لكل 10 دقائق لكل IP).
- **نوع الملف** يُحدَّد من magic bytes فقط، وإيصالات الحوالات في حاوية خاصة لا تصبح عامة أبداً.
- **مفتاح الذكاء الاصطناعي** من اللوحة مشفّر بـ AES-256-GCM ولا يغادر الخادم.
- **إعادة التوجيه بعد الدخول** تمر عبر `safeNextPath()` لمنع open redirect.

## النشر

- **الإنتاج:** Vercel، المنطقة `fra1`، ومشروع Neon في `eu-central-1`.
- **قابلية النقل:** لا يعتمد الكود على ميزة خاصة بـ Vercel بلا بديل، فيعمل على VPS (مع `proxy_set_header X-Forwarded-For $remote_addr;` في nginx).
- **الـ Cron:** أي مجدول (cron-job.org، crontab…) يستدعي:

  ```bash
  curl -H "Authorization: Bearer $CRON_SECRET" https://<domain>/api/cron/expire-orders
  ```

- **خطوات الإطلاق الكاملة:** [`docs/LAUNCH.md`](docs/LAUNCH.md) (وبالعربية [`docs/LAUNCH.ar.md`](docs/LAUNCH.ar.md)).

## التوثيق

| الملف | المحتوى |
|---|---|
| [`CLAUDE.md`](CLAUDE.md) | القواعد والقرارات الثابتة للمشروع (المرجع الأساسي للمطورين) |
| [`DESIGN.md`](DESIGN.md) | نظام التصميم: الألوان، الخطوط، المسافات، المكونات |
| [`docs/PROJECT-BRIEF.md`](docs/PROJECT-BRIEF.md) | الهدف والحالة الحالية |
| [`docs/ROADMAP.md`](docs/ROADMAP.md) | المراحل والجلسات |
| [`docs/design/README.md`](docs/design/README.md) | دليل تصميم الشاشات |
| [`docs/LAUNCH.md`](docs/LAUNCH.md) | خطوات الإطلاق والإعداد الحالي |
| [`docs/AI-AGENT.md`](docs/AI-AGENT.md) | خطة مساعد الذكاء الاصطناعي |

---

<div align="center">

مشروع خاص — جميع الحقوق محفوظة © SAM Kozmetik

</div>
