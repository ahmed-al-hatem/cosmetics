<div dir="rtl">

# دليل الإطلاق — المرحلة 9

> نسخة عربية من `docs/LAUNCH.md`. **المرجع هو النسخة الإنجليزية**: أي تعديل بينعمل هناك أولاً وبعدين هون.

هاد الترتيب لنطلّق SAM Kozmetik. جنب كل خطوة مكتوب **مين** بيعملها: صاحب المتجر (الحسابات، الـ DNS، القيم الحقيقية) أو Claude (الكود والفحوصات).
في سكربتين بيفحصوا النتيجة، والاتنين **بيقروا بس** وما بيكتبوا شي:

| الأمر | شو بيفحص |
|---|---|
| `pnpm launch:ready` | قاعدة بيانات الـ production (جوّا transaction `read only`) و `content/legal/ar`: الـ migrations، الأدمن الفعّالين، سعر الصرف، بيانات المتجر، طرق الدفع مقابل الحسابات البنكية ورقم الواتساب، chat id تيليجرام، أسعار الشحن، المنتجات المنشورة، مفاتيح الـ rate limit، النصوص القانونية المؤقتة. مع `DB_TARGET=test` بيفحص branch الـ test. |
| `pnpm launch:site https://<الدومين>` | الموقع المنشور: الرئيسية 200 مع `lang="ar" dir="rtl"`، الـ canonical و robots و sitemap على الدومين الحقيقي، هيدرات الأمان (CSP، HSTS، nosniff، Referrer-Policy، Permissions-Policy، بدون `X-Powered-By`، بدون `noindex`)، تحويل http ← https، `/tr` و `/en` بيرجعوا 404، صفحة مش موجودة ← 404، `/admin` ← `/login`، الـ cron بيرجع 401 بدون توكن، `/api/auth/ok` بيرجع 200. |

✗ = لازم ينصلح قبل الإطلاق، ! = تحذير. السكربتين بيطلعوا بـ exit 1 إذا في ✗.

الوضع بتاريخ 2026-11-21 (`pnpm launch:ready` على الـ production): الـ migrations كلها مطبّقة (6/6)، أدمن واحد، سعر الصرف 50.0000 (من الـ seed)، بيانات المتجر فاضية، ما في حساب بنكي، طلبات الواتساب مفعّلة بدون رقم للمتجر، ما في chat id لتيليجرام، أسعار الشحن من الـ seed، ما في منتجات، والنصوص القانونية الأربعة مؤقتة.

## الوضع الحالي (2026-11-21)

- ما في دومين لسا ← المتجر بيطلع أول شي على `https://sam-kozmetik.vercel.app`؛ خطوات الدومين و Resend والـ DNS بتستنى لتشتريه (الـ DNS رح يكون على Cloudflare).
- مشروع Vercel `sam-kozmetik` مربوط بـ GitHub (`main`)، Next.js، Node 24، المنطقة `fra1`. حماية Vercel على نسخ المعاينة بس. ما في deploy لسا.
- Claude حط: `NEXT_PUBLIC_SITE_URL` و `BETTER_AUTH_URL` = رابط vercel.app، وأسماء الـ buckets، ومفاتيح Turnstile التجريبية على Preview.
- الأسرار بتحطها أنت بلوحة Vercel: خطوة خطوة بـ `docs/LAUNCH-STEPS.ar.md`. الصور على الـ buckets الموجودة `cosmetics-public` / `cosmetics-receipts`.
- **المتجر شغّال من 2026-11-21** (`bc21e5a`): `pnpm launch:site` ← ولا ✗، وتحذير واحد (الـ CSP لسا Report-Only). ما في أخطاء بالسيرفر. ما في Resend لسا (بده دومين) ← ما في إيميل استرجاع كلمة السر لهلق.
- قبل الخطوة 8: المتصفح سجّل خرق Report-Only واحد بـ `/checkout` (`unsafe-eval`) — لازم نعرف مصدره قبل التفعيل.

## 1. المحتوى والإعدادات (صاحب المتجر، من `/admin`)

1. **بيانات المتجر** (`/admin/settings`): الاسم، الهاتف، الواتساب، الإيميل، العنوان، ساعات الدوام، روابط التواصل.
2. **الدفع**: حساب بنكي واحد على الأقل (IBAN) إذا ضل التحويل البنكي مفعّل؛ وطلبات الواتساب بدها رقم واتساب المتجر. الدفع عند الاستلام بيضل مطفي إلا إذا بدك ياه.
3. **سعر الصرف**: سعر الدولار ← الليرة لليوم.
4. **تيليجرام**: اعمل البوت من @BotFather (التوكن ← `TELEGRAM_BOT_TOKEN` على Vercel)، ضيفه لمجموعة المتجر، حط الـ chat id بالإعدادات، واكبس «رسالة تجريبية».
5. **أسعار الشحن**: المناطق وشرائح الـ desi لسا القيم المؤقتة من الـ seed، وما في شاشة إلها باللوحة لسا — بتبعت الأسعار الحقيقية و Claude بيحدّثها (جلسة قصيرة؛ الكتابة على الـ production بدها موافقتك).
6. **الأدمن التاني**: شغّل الـ seed مرة تانية ببيانات الشخص التاني (بيضيف الناقص بس، وإذا الحساب موجود بيرقّيه لأدمن):
   ```powershell
   $env:ADMIN_EMAIL="<إيميل الأدمن التاني>"; $env:ADMIN_PASSWORD="<كلمة سر مؤقتة>"; pnpm db:seed
   ```
   بعدها الأدمن التاني بيغيّر كلمة السر من «نسيت كلمة السر» (بدها الخطوة 5 تحت).
7. **المنتجات**: استيراد من `/admin/products/import`، إضافة الصور، والنشر.
8. **النصوص القانونية** (صاحب المتجر ← Claude): الملفات الأربعة بـ `content/legal/ar/` (`kvkk`، `distance-sales`، `privacy`، `returns`). Claude بيحط النص الحقيقي بكل ملف — أول سطر `# <العنوان>`، بعده فقرة بتصير وصف الصفحة (meta description) — وبيشيل سطر `<!-- placeholder`. أي تغيير بالنص = redeploy.

الخطوة بتخلص لما `pnpm launch:ready` ما يطلّع ولا ✗ (سطر الـ rate limit بيستنى الخطوة 7).

## 2. Cloudflare (صاحب المتجر)

1. **Turnstile**: ضيف widget (نوع Managed) للدومين و `www.<الدومين>`. الـ Site key ← `NEXT_PUBLIC_TURNSTILE_SITE_KEY`، والـ Secret ← `TURNSTILE_SECRET_KEY`. محلياً وبالـ CI منضل على مفاتيح الاختبار تبع Cloudflare.
2. **R2**: الـ bucket العام بده رابط عام لصور المنتجات — دومين خاص متل `img.<الدومين>` (أحسن من `r2.dev` لأن Cloudflare بيحدّ عدد الطلبات عليه). هالرابط هو `R2_PUBLIC_URL`. bucket الإشعارات بيضل خاص. اعمل API token للـ production محصور بالـ bucketين.

## 3. مشروع Vercel (صاحب المتجر، و Claude بيدلّك)

1. استورد `ahmed-al-hatem/cosmetics` من GitHub. الـ Framework: Next.js، ومدير الحزم: pnpm. منطقة الـ functions مثبّتة على **`fra1`** بـ `vercel.json` (جنب Neon `eu-central-1`)؛ على VPS الملف ما إله تأثير.
2. متغيرات البيئة — نطاق **Production**:

   | المتغير | القيمة |
   |---|---|
   | `DATABASE_URL` | Neon `production`، النسخة الـ pooled (فيها `-pooler`) |
   | `BETTER_AUTH_SECRET` | جديد: `openssl rand -hex 32` (مش نفس اللي محلياً) |
   | `BETTER_AUTH_URL` | `https://<الدومين>` |
   | `NEXT_PUBLIC_SITE_URL` | `https://<الدومين>` (نفس اللي فوق، بدون `/` بالآخر) |
   | `BETTER_AUTH_TRUSTED_ORIGINS` | `https://www.<الدومين>` بس إذا `www` بيعرض الموقع بدل ما يحوّل |
   | `NEXT_PUBLIC_TURNSTILE_SITE_KEY`، `TURNSTILE_SECRET_KEY` | الخطوة 2.1 |
   | `R2_ACCOUNT_ID`، `R2_ACCESS_KEY_ID`، `R2_SECRET_ACCESS_KEY`، `R2_PUBLIC_BUCKET`، `R2_PRIVATE_BUCKET`، `R2_PUBLIC_URL` | الخطوة 2.2 |
   | `TELEGRAM_BOT_TOKEN` | الخطوة 1.4 |
   | `RESEND_API_KEY`، `EMAIL_FROM` | الخطوة 5 (الاتنين سوا أو ولا واحد) |
   | `CRON_SECRET` | جديد: `openssl rand -hex 32` |
   | `CSP_ENFORCE` | خلّيه فاضي لحد الخطوة 8 |

   مش على Vercel: `DATABASE_URL_TEST`، `ADMIN_EMAIL`، `ADMIN_PASSWORD` (للسكربتات المحلية بس).
   نطاق **Preview**: نفس القيم، إلا `DATABASE_URL` = branch الـ `test` بـ Neon — نسخة المعاينة لازم ما تكتب طلبات بالـ production أبداً.
3. متغير ناقص أو غلط بيوقّع النشر وقت الإقلاع، مع قائمة بكل الأسماء الغلط (`src/instrumentation.ts`).
4. `NEXT_PUBLIC_*` و `CSP_ENFORCE` و `R2_PUBLIC_URL` بينقروا وقت الـ build ← تغييرهم بده redeploy.

## 4. الدومين والـ DNS (صاحب المتجر)

1. بـ Vercel ← Domains: ضيف `<الدومين>` و `www.<الدومين>`، والـ `www` بيحوّل (308) للدومين الأساسي.
2. حط السجلات اللي بيعطيك ياها Vercel عند مزوّد الـ DNS (`A` للأساسي، `CNAME` للـ `www`). استنى لحد ما تطلع الشهادة.
3. `pnpm launch:site https://<الدومين>` — كل الأسطر ✓ إلا الـ CSP (Report-Only، تحذير لحد الخطوة 8).

## 5. الإيميل — استرجاع كلمة السر (Claude + صاحب المتجر)

1. Claude بيضيف الدومين بـ Resend (منطقة `eu-west-1`) وبيعطيك سجلات الـ DNS (DKIM `TXT`، و `MX` + SPF `TXT` على الـ subdomain `send`). هاد بده connector الـ Resend يكون مفوَّض عند Claude (`/mcp`)، أو بتعملها أنت من لوحة Resend.
2. صاحب المتجر بيحط السجلات عند مزوّد الـ DNS؛ استنى لحد ما يصير «Verified».
3. مفتاح production **للإرسال بس** ومحصور بهالدومين ← `RESEND_API_KEY`؛ و `EMAIL_FROM` = `SAM Kozmetik <no-reply@<الدومين>>`. بعدها redeploy.
4. استرجاع حقيقي من `/forgot-password` لازم يوصل للـ inbox (مش للـ spam).
5. احذف مفتاح التطوير `sam-kozmetik-dev` (مرسل الـ sandbox، موجود بـ `.env.local` بس).

## 6. المجدول (صاحب المتجر)

[cron-job.org](https://cron-job.org) (مجاني) — مهمة كل 15 دقيقة:

- الرابط `https://<الدومين>/api/cron/expire-orders`، الطريقة `GET`
- الهيدر `Authorization: Bearer <CRON_SECRET>`
- المتوقع `200` مع JSON (`{"checked":0,"cancelled":0,"failed":0}`)؛ إذا رجع `401` معناها السر مختلف عن اللي على Vercel.

على VPS، الـ crontab بيعمل نفس الشي: `*/15 * * * * curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://<الدومين>/api/cron/expire-orders`.

## 7. طلبات تجريبية حقيقية (صاحب المتجر + Claude)

على الموقع المنشور، من موبايل:

1. **تحويل بنكي**: طلب ← ارفع إشعار من `/order/<token>` ← تنبيه تيليجرام ← اعتمده من `/admin/orders` ← الحالة `new` والدفع `verified`.
2. **واتساب**: طلب ← بيفتح الواتساب مع الطلب ← أكّده من اللوحة بـ «مدفوع» أو «عند الاستلام».
3. **عند الاستلام**: بس إذا فعّلته — طلب ← الحالة `new` مباشرة.
4. تتبّع طلب من `/track` برقمه والهاتف.
5. ألغِ الطلبات التجريبية من اللوحة مع سبب (الحجز بيتحرّر) — بدون ما تنحذف أي صفوف.
6. سجّل دخول مرة، وبعدها `pnpm launch:ready`: سطر الـ rate limit لازم يبيّن IPs حقيقية. إذا طلع `no-trusted-ip` معناها هيدر IP الزبون غلط (شوف CLAUDE.md ← Security).

## 8. تفعيل الـ CSP (بموافقة صاحب المتجر)

1. تنقّل بالمتجر واللوحة (الـ checkout مع Turnstile، صور المنتجات، معاينة الإشعار) والـ DevTools مفتوحة: لازم ما يطلع ولا خرق `Content-Security-Policy-Report-Only`.
2. بموافقتك: `CSP_ENFORCE=true` على Vercel (Production) ← redeploy.
3. `pnpm launch:site https://<الدومين>` ← `✓ CSP — enforced`، ونفس الصفحات لسا شغالة.

## 9. بعد الإطلاق

- Google Search Console: وثّق الدومين، وابعت `https://<الدومين>/sitemap.xml`.
- التركي والإنجليزي بيضلّوا مطفيين (`enabledLocales` بـ `src/config/site.ts`) لحد ما تجهز ترجمتهم — `launch:site` بيتأكد إنه `/tr` و `/en` بيرجعوا 404.
- علّم البنود تحت "After deploy" بـ `docs/PROJECT-BRIEF.md`، وحط ✅ للمرحلة 9 بـ `docs/ROADMAP.md`.

</div>
