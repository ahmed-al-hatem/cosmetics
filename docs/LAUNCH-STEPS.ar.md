<div dir="rtl">

# خطواتك للإطلاق — بالتفصيل

> الدليل الكامل بالترتيب: `docs/LAUNCH.ar.md`. هاد الملف فيه **الخطوات اللي لازم تعملها أنت بإيدك**، خطوة خطوة، بالوضع الحالي (2026-11-21):
> ما في دومين لسا، فالمتجر بيطلع أول شي على **`https://sam-kozmetik.vercel.app`**، ولما تشتري الدومين منحوّله.

## شو عمل Claude

- **Vercel**: انعمل مشروع `sam-kozmetik` مربوط بـ GitHub (`ahmed-al-hatem/cosmetics`، الفرع `main`)، Next.js، Node 24، المنطقة `fra1`. الحماية صارت على نسخ المعاينة (Preview) بس، حتى `sam-kozmetik.vercel.app` يفتح لأي زبون بدون تسجيل دخول بـ Vercel.
- **متغيرات انضافت على Vercel** (مش سرية):

  | المتغير | القيمة | البيئة |
  |---|---|---|
  | `NEXT_PUBLIC_SITE_URL` | `https://sam-kozmetik.vercel.app` | Production + Preview |
  | `BETTER_AUTH_URL` | `https://sam-kozmetik.vercel.app` | Production + Preview |
  | `R2_PUBLIC_BUCKET` | `cosmetics-public` | Production + Preview |
  | `R2_PRIVATE_BUCKET` | `cosmetics-receipts` | Production + Preview |
  | `NEXT_PUBLIC_TURNSTILE_SITE_KEY`، `TURNSTILE_SECRET_KEY` | مفاتيح الاختبار العامة تبع Cloudflare | Preview بس |

- **Neon**: قاعدة الـ production جاهزة (6/6 migrations)؛ ما في شي ينعمل عليها هلق.
- **Resend**: ما انعمل شي — بده دومين. بنكمّله لما تشتريه (Claude بيضيف الدومين وبيعطيك سجلات الـ DNS لـ Cloudflare).
- **ما انعمل deploy لسا**: أول deploy بيفشل إذا ناقص أي متغير إلزامي، فمنستنى لتخلّص الخطوات 1–3.

**ليش ما حط Claude الأسرار بنفسه؟** كلمات السر والمفاتيح والتوكنات (رابط قاعدة البيانات، أسرار Cloudflare وتيليجرام) ما بيدخّلها Claude بأي مكان — أنت بتحطها مباشرة بلوحة Vercel.

---

## كيف تضيف متغير على Vercel (رح تعيدها كذا مرة)

1. افتح https://vercel.com وادخل على مشروع **sam-kozmetik**.
2. **Settings** (فوق) ← **Environment Variables** (يسار).
3. بخانة **Key** اكتب اسم المتغير، وبخانة **Value** القيمة.
4. تحت **Environments** علّم البيئة المطلوبة بالجدول (Production و/أو Preview) وشيل العلامة عن **Development**.
5. فعّل **Sensitive** للقيم السرية (مكتوب بالجدول). بعد الحفظ ما حدا بيقدر يشوفها، ولا حتى أنت — إذا ضاعت بتعمل وحدة جديدة.
6. **Save**.

---

## الخطوة 1 — الأسرار الأساسية على Vercel

| المتغير | من وين | البيئة | Sensitive |
|---|---|---|---|
| `DATABASE_URL` | قيمة `DATABASE_URL` بملف `.env.local` عندك (رابط Neon `production`، فيه `-pooler`) | **Production بس** | ✅ |
| `DATABASE_URL` (مرة تانية) | قيمة `DATABASE_URL_TEST` بملف `.env.local` (branch الـ `test`) | **Preview بس** | ✅ |
| `BETTER_AUTH_SECRET` | سر **جديد** (تحت) — مش نفس اللي بـ `.env.local` | Production + Preview | ✅ |
| `CRON_SECRET` | سر **جديد** تاني (تحت). احفظه عندك، رح تحتاجه بالخطوة 5 | Production + Preview | ✅ |

> ⚠️ `DATABASE_URL` بينضاف **مرتين**: مرة بقيمة الـ production وعليه Production بس، ومرة بقيمة الـ test وعليه Preview بس. هيك نسخة المعاينة ما بتكتب طلبات على المتجر الحقيقي أبداً.

**توليد سر جديد** — افتح PowerShell وشغّل (كل مرة بيطلع سر مختلف؛ شغّله مرتين، مرة لكل متغير):

```powershell
[Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32)).ToLower()
```

---

## الخطوة 2 — Cloudflare Turnstile (حماية الطلب ورفع الإشعار من البوتات)

1. افتح https://dash.cloudflare.com وسجّل دخول (حساب مجاني بيكفي).
2. افتح صفحة Turnstile مباشرة: https://dash.cloudflare.com/?to=/:account/turnstile
   (بالقائمة الجديدة Turnstile مش تحت **Build** — نزّل بالقائمة لقسم الحماية **Protect & Connect** ← **Application security** ← **Turnstile**، أو اكبس **Ask AI**/البحث فوق واكتب Turnstile.)
3. **Add widget**.
4. **Widget name**: `SAM Kozmetik`.
5. **Hostname management** ← **Add hostnames** ← اكتب `sam-kozmetik.vercel.app` ← **Add**.
   (لما تشتري الدومين، بترجع لهون وبتضيف الدومين و `www.<الدومين>`.)
6. **Widget Mode**: **Managed**.
7. **Would you like to opt for pre-clearance?** ← **No**.
8. **Create**.
9. بتطلعلك قيمتين:
   - **Site Key** ← على Vercel: `NEXT_PUBLIC_TURNSTILE_SITE_KEY`، **Production بس**، بدون Sensitive (هاد مفتاح عام بيظهر بالصفحة).
   - **Secret Key** ← على Vercel: `TURNSTILE_SECRET_KEY`، **Production بس**، ✅ Sensitive.

> Preview عليه مفاتيح الاختبار من قبل — لا تغيّرها.

---

## الخطوة 3 — Cloudflare R2 (صور المنتجات وإشعارات الحوالة)

### 3.1 تفعيل R2
1. بنفس لوحة Cloudflare: من القائمة اليسار **R2 Object Storage**.
2. إذا أول مرة: بيطلب تفعيل R2 وإضافة بطاقة دفع. الخطة المجانية بتشمل 10GB تخزين، وهاد بيكفي لـ 500 منتج بزيادة، بس R2 ما بيتفعّل بدون بطاقة.

### 3.2 الـ bucket العام (صور المنتجات)

> عندك الـ bucketين من قبل: `cosmetics-public` و `cosmetics-receipts` — Vercel صار عليهم. ما تعمل جداد: تخطّى «Create bucket» وكمّل من الخطوة 5 جوّا `cosmetics-public`. بـ `cosmetics-receipts` في ملفات من التجارب (`receipts/`) — ما بتضر، وإذا بدك امسحها.

1. **Create bucket**.
2. **Bucket name**: `cosmetics-public` (بالضبط هيك — Vercel عليه هالاسم).
3. **Location**: **Automatic**، أو **Location hint** ← **Eastern Europe (EEUR)** (أقرب لتركيا).
4. **Default Storage Class**: Standard ← **Create bucket**.
5. جوّا الـ bucket: **Settings** ← قسم **Public access** ← **R2.dev subdomain** ← **Allow Access** ← اكتب `allow` وأكّد.
6. انسخ **Public R2.dev Bucket URL** (شكله `https://pub-xxxxxxxx.r2.dev`) ← على Vercel: `R2_PUBLIC_URL`، **Production + Preview**، بدون Sensitive.
   (بعد ما تشتري الدومين منحوّله لدومين خاص متل `img.<الدومين>` — أسرع وما عليه حدود.)

### 3.3 الـ bucket الخاص (إشعارات الحوالة)
1. ارجع لـ **R2 Object Storage** ← **Create bucket**.
2. **Bucket name**: `cosmetics-receipts` (بالضبط).
3. نفس الـ Location ← **Create bucket**.
4. ⚠️ **لا تفعّل** Public access لهالـ bucket أبداً. فيه صور إشعارات الزبائن، واللوحة بتفتحها بروابط مؤقتة لـ 5 دقايق.

### 3.4 الـ Account ID
- بصفحة **R2 Object Storage** الرئيسية، على اليمين: **Account Details** ← **Account ID** (32 حرف/رقم).
- على Vercel: `R2_ACCOUNT_ID`، **Production + Preview**، بدون Sensitive. **الـ ID لحاله**، مش الرابط `https://….r2.cloudflarestorage.com`.

### 3.5 مفتاح API
1. بصفحة **R2 Object Storage**: **Manage R2 API Tokens** (أو **API** ← **Manage API tokens**).
2. **Create API token** (من نوع **User API Token** أو **Account API Token**، الاتنين بيمشوا).
3. **Token name**: `sam-kozmetik-vercel`.
4. **Permissions**: **Object Read & Write**.
5. **Specify bucket(s)** ← **Apply to specific buckets only** ← اختار `cosmetics-public` و `cosmetics-receipts`.
6. **TTL**: **Forever** ← **Create API Token**.
7. بتطلع قيم **مرة وحدة بس** — انسخهم فوراً:
   - **Access Key ID** ← على Vercel: `R2_ACCESS_KEY_ID`، Production + Preview، ✅ Sensitive.
   - **Secret Access Key** ← على Vercel: `R2_SECRET_ACCESS_KEY`، Production + Preview، ✅ Sensitive.

---

## الخطوة 4 — تيليجرام (تنبيه بكل طلب جديد وكل إشعار حوالة)

### 4.1 إنشاء البوت
1. بتيليجرام افتح محادثة مع **@BotFather** (عليه علامة التوثيق الزرقا).
2. ابعت `/newbot`.
3. بيسألك عن الاسم: اكتب `SAM Kozmetik Orders`.
4. بيسألك عن الـ username: لازم ينتهي بـ `bot` ويكون مش مأخوذ، مثلاً `sam_kozmetik_orders_bot`.
5. بيرد عليك برسالة فيها **التوكن** (شكله `1234567890:AAH…`).
6. على Vercel: `TELEGRAM_BOT_TOKEN`، **Production بس**، ✅ Sensitive. لا تبعت التوكن لحدا: اللي معه التوكن بيتحكم بالبوت.

### 4.2 مجموعة المتجر
1. اعمل مجموعة جديدة بتيليجرام (مثلاً «طلبات SAM Kozmetik») وضيف فيها الأدمنين.
2. ضيف البوت للمجموعة: **Add members** ← ابحث عن الـ username تبع البوت ← ضيفه.

### 4.3 معرفة الـ chat id
1. بالمجموعة ابعت رسالة فيها ذكر للبوت، مثلاً: `/start@sam_kozmetik_orders_bot` (بالـ username تبعك).
2. بالمتصفح افتح (حط التوكن مكان `<TOKEN>`):
   `https://api.telegram.org/bot<TOKEN>/getUpdates`
3. بالنتيجة دوّر على `"chat":{"id":-100…` — الرقم السالب هو الـ **chat id** (بيبلّش بـ `-` وغالباً `-100`).
   - إذا طلع `{"ok":true,"result":[]}`: ابعت رسالة جديدة بالمجموعة وحدّث الصفحة.
   - إذا لقيت أكتر من id: خود آخر واحد (تيليجرام بيغيّر الـ id لما المجموعة تتحول لـ supergroup).
4. الـ chat id **مش سر** وما بينحط على Vercel: بيتحط بلوحة المتجر بعد أول deploy: `/admin/settings` ← قسم **تيليجرام** ← الصق الـ chat id ← **رسالة تجريبية** ← لازم توصل رسالة للمجموعة ← **حفظ التغييرات**.

---

## الخطوة 5 — بعد ما تخلّص 1–4: قلّي «جاهز»

Claude بيعمل push للكود، وVercel بيعمل أول deploy لحاله. بعدها Claude بيشغّل `pnpm launch:site https://sam-kozmetik.vercel.app` وبيصلّح أي شي بيطلع.

## الخطوة 6 — المجدول cron-job.org (بعد أول deploy ناجح)

1. افتح https://cron-job.org ← **Sign up** (مجاني) وأكّد الإيميل.
2. **Cronjobs** ← **Create cronjob**.
3. **Title**: `SAM Kozmetik — expire orders`.
4. **URL**: `https://sam-kozmetik.vercel.app/api/cron/expire-orders`
5. **Execution schedule**: **Every 15 minutes**.
6. تبويب **Advanced**:
   - **Request method**: `GET`.
   - **Headers** ← **Add**: الاسم `Authorization`، القيمة `Bearer ` وبعدها الـ `CRON_SECRET` اللي ولّدته بالخطوة 1 (كلمة Bearer، مسافة، السر).
   - **Treat redirects with HTTP 3xx status code as success**: خلّيها مطفية.
7. **Test run** ← لازم يرجع **200** وجسم متل `{"checked":0,"cancelled":0,"failed":0}`.
   - **401** = السر بالهيدر مش نفس `CRON_SECRET` على Vercel.
8. **Save**. (لما تشتري الدومين، غيّر الرابط للدومين الجديد.)

## الخطوة 7 — بيانات المتجر من اللوحة (بعد أول deploy)

ادخل على `https://sam-kozmetik.vercel.app/login` بحساب الأدمن، وبعدين `/admin/settings`:
- بيانات المتجر (الاسم إلزامي)، رقم الواتساب، حساب بنكي (IBAN)، سعر الصرف لليوم، الـ chat id تبع تيليجرام.
- ابعتلي أسعار الشحن الحقيقية والنصوص القانونية الأربعة (`kvkk`، `distance-sales`، `privacy`، `returns`).
- Claude بيشغّل `pnpm launch:ready` ليتأكد إنه ما ضل ولا ✗.

## لما تشتري الدومين (لاحقاً)

قلّي اسمه، وClaude بيعمل:
1. بيضيفه على Vercel (مع `www` بيحوّل للأساسي) وبيعطيك سجلات الـ DNS لـ Cloudflare.
2. بيغيّر `NEXT_PUBLIC_SITE_URL` و `BETTER_AUTH_URL` للدومين.
3. بيضيف الدومين بـ Resend وبيعطيك سجلاته، وبعد التوثيق بيكمّل الإيميل.

وأنت بتضيف الدومين لـ Turnstile (الخطوة 2.5)، وبتعمل دومين خاص للصور بـ R2 (اختياري)، وبتحدّث رابط cron-job.org.

</div>
