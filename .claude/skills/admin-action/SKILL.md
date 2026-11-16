---
name: admin-action
description: Use when building any admin dashboard feature that reads or changes data (orders, products, categories, inventory, settings, receipts). Gives the server-action pattern — admin guard, Zod, transaction, audit trail, revalidation, typed result — plus the admin page layout conventions.
---

# أكشن لوحة التحكم

كل عملية باللوحة بتمشي على نفس النمط. الأدمن شخصين بنفس الصلاحيات، بس كل واحد بحسابه، وكل تعديل لازم ينعرف مين عمله.

## 1. النمط
ملف بـ `src/features/<domain>/server/actions.ts`:

```ts
"use server";

import { updateTag } from "next/cache";
import { revalidateLocalePath } from "@/i18n/revalidate";
import { requireAdmin } from "@/features/auth/server/guard";
import type { AuthErrorCode } from "@/features/auth/errors";
import { tags } from "@/config/cache-tags";
import { db } from "@/db";
import { type ActionResult, type CommonErrorCode, toActionResult } from "@/utils/action-result";
import { somethingSchema } from "@/features/<domain>/schemas"; // بأولها import "@/i18n/zod"
import type { SomethingErrorCode } from "@/features/<domain>/errors";

export async function updateSomethingAction(
  raw: unknown,
): Promise<ActionResult<void, SomethingErrorCode | AuthErrorCode | CommonErrorCode>> {
  try {
    // 1. الصلاحية أولاً — قبل Zod، حتى غير الأدمن ما يعرف الحقول.
    //    جوا الـ try: AuthError (UNAUTHORIZED / FORBIDDEN) بيرجع ActionResult مش exception
    const admin = await requireAdmin();
    const parsed = somethingSchema.safeParse(raw);   // 2. التحقق
    if (!parsed.success) return toActionResult(parsed.error); // INVALID_INPUT + fieldErrors

    await db.transaction(async (tx) => {           // 3. transaction لأي تعديل على أكثر من صف
      // ...
      // 4. سجّل مين عمل التعديل: changedBy / createdBy / updatedBy = admin.id
      // أخطاء الأعمال: throw new SomethingError("CODE", details) — class بيورث AppError
    });
  } catch (e) {
    return toActionResult<SomethingErrorCode | AuthErrorCode>(e); // AppError ← كوده، غير هيك ← UNKNOWN (بينطبع بالسيرفر بس)
  }

  // 5. صفحات اللوحة dynamic (ما بتتخزّن) — ما بدها revalidate؛ الكلاينت بيعمل router.refresh() بعد النجاح
  updateTag(tags.settings);                         // بيانات مكاشة بـ tag (read-your-writes، بالـ actions بس)
  revalidateLocalePath("/products/<slug>");         // صفحة متجر محددة — ممنوع revalidatePath مباشرة (ESLint)
  // + صفحات المتجر المتأثرة (شوف seo-page skill §6)
  return { ok: true, data: undefined };            // 6. ActionResult
}
```

- أكواد الأخطاء: array `as const` بـ `features/<domain>/errors.ts` (نقي — الواجهة بتستورده)، وكل كود إله `errors.<CODE>` بـ `messages/ar.json` (ملف errors جديد ← ضيفه لـ `ALL_CODES` بـ `src/i18n/errors.test.ts`).
- `details` بيوصل للمتصفح — ممنوع فيه شي سري.
- `src/features/auth/server/guard.ts` (الـ DAL):
  - `requireAdmin()` للـ actions: بدون جلسة ← `AuthError("UNAUTHORIZED")`، مش أدمن **أو محظور** (`banned = true` حتى لو `role = admin`) ← `AuthError("FORBIDDEN")`. بيرجّع `{ id, email, name }`.
  - `requireAdminPage()` للصفحات (بالـ layout `app/[locale]/(admin)/admin/layout.tsx`): بدون جلسة ← `/login?next=/admin`، مش أدمن أو محظور ← `notFound()`.
  - `getSession()` (React `cache` — مرة لكل request). الفحص النقي `isActiveAdmin()` بـ `features/auth/roles.ts`.
- مثال كامل: `features/settings/server/actions.ts` (`updateStoreProfileAction`) واختباره `store-profile.int.test.ts` (جلسة وهمية عبر `vi.mock("@/lib/auth")`، والكتابة حقيقية على `test`).
- **ممنوع** الاعتماد على الـ middleware وحده للحماية — كل action بيتحقق بنفسه.
- الـ action ما بيرجع كائن Drizzle كامل للمتصفح؛ بيرجع الحقول اللي الواجهة محتاجتها بس.

## 2. قواعد حسب الميزة
| الميزة | القاعدة |
|---|---|
| حالة الطلب | عبر `transitionOrder()` فقط. `cancelled` بدها `cancelReason`، `shipped` بدها `carrierName` + `trackingNumber`، تأكيد طلب واتساب بده `paymentStatus` (`verified` / `collect_on_delivery`)، و `returned` بياخد `restock` (false = ما بيرجع للرف). تمديد المهلة: `extendPaymentDue()` |
| المخزون | عبر `applyStockMovement()` فقط، مع نوع الحركة والسبب (`note`) إلزامي للتعديل اليدوي |
| سعر الصرف | صف جديد بـ `exchange_rates` (ممنوع update)، وبعده `revalidateAllPages()` (`@/i18n/revalidate`) |
| مراجعة الإشعار | عبر `reviewReceipt()`؛ والرفض سببه إلزامي |
| الحذف | منتجات وتصنيفات: **أرشفة** (`status = "archived"` / `isActive = false`)، مش حذف |
| الإعدادات | `settings` صف لكل مفتاح، مع `updatedBy` |

## 3. صفحات اللوحة
- Server component بيجيب البيانات، وclient component للفورم أو الجدول.
- الجداول: فلترة وبحث بالـ URL (`searchParams`) حتى الرابط ينحفظ ويتشارك بين الأدمنين، وpagination من السيرفر (25 صف).
- الفورمات: `react-hook-form` + `zodResolver` بنفس Zod schema تبع الـ action، و `fieldErrors` ← `setError` (skill `client-state` §2–3).
- بعد النجاح: toast بالعربي، وبعد الفشل: رسالة الخطأ جنب الحقل أو بأعلى الفورم.
- العمليات اللي ما بترجع (إلغاء طلب، رفض إشعار، أرشفة): dialog تأكيد.
- كل صفحة تحت `app/[locale]/(admin)/admin/` — الـ layout بيستدعي `requireAdminPage()`، والـ actions بيستدعوا `requireAdmin()` لحالهم.

## 4. اختبارات
لكل action جديد بيعدّل بيانات: اختبار integration بيتأكد إنه
- غير الأدمن (بدون جلسة، زبون، أدمن محظور) بيترفض وما بينكتب شي
- التعديل انكتب صح
- سجل التدقيق (history / movements) فيه `admin.id`

## Checklist
- [ ] `requireAdmin()` أول سطر
- [ ] Zod على كل input
- [ ] transaction إذا أكثر من كتابة
- [ ] مين عمل التعديل مسجّل
- [ ] `updateTag` / `revalidateLocalePath` لصفحات المتجر المتأثرة (مش `revalidatePath`)
- [ ] بيرجع `ActionResult` عبر `toActionResult`، وكل كود جديد إله `errors.<CODE>`
- [ ] نصوص الواجهة من `messages/ar.json`
