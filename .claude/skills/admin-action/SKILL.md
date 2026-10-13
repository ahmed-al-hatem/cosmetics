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

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/features/auth/server/guard";
import { db } from "@/db";
import { type ActionResult, type CommonErrorCode, toActionResult } from "@/utils/action-result";
import { somethingSchema } from "@/features/<domain>/schemas"; // بأولها import "@/i18n/zod"
import type { SomethingErrorCode } from "@/features/<domain>/errors";

export async function updateSomethingAction(
  raw: unknown,
): Promise<ActionResult<void, SomethingErrorCode | CommonErrorCode>> {
  const admin = await requireAdmin();              // 1. الصلاحية أولاً — قبل Zod، حتى غير الأدمن ما يعرف الحقول
  const parsed = somethingSchema.safeParse(raw);   // 2. التحقق
  if (!parsed.success) return toActionResult(parsed.error); // INVALID_INPUT + fieldErrors

  try {
    await db.transaction(async (tx) => {           // 3. transaction لأي تعديل على أكثر من صف
      // ...
      // 4. سجّل مين عمل التعديل: changedBy / createdBy / updatedBy = admin.id
      // أخطاء الأعمال: throw new SomethingError("CODE", details) — class بيورث AppError
    });
  } catch (e) {
    return toActionResult<SomethingErrorCode>(e);  // AppError ← كوده، غير هيك ← UNKNOWN (بينطبع بالسيرفر بس)
  }

  revalidatePath("/admin/...");                     // 5. اللوحة
  // + صفحات المتجر المتأثرة (شوف seo-page skill)
  return { ok: true, data: undefined };            // 6. ActionResult
}
```

- أكواد الأخطاء: array `as const` بـ `features/<domain>/errors.ts` (نقي — الواجهة بتستورده)، وكل كود إله `errors.<CODE>` بـ `messages/ar.json` (ملف errors جديد ← ضيفه لـ `ALL_CODES` بـ `src/i18n/errors.test.ts`).
- `details` بيوصل للمتصفح — ممنوع فيه شي سري.
- `requireAdmin()` بـ `src/features/auth/server/guard.ts` (بينكتب بجلسة 4.6): بيجيب الـ session من Better Auth، وإذا مش `role === "admin"` بيرمي (أو `redirect` بالصفحات).
- **ممنوع** الاعتماد على الـ middleware وحده للحماية — كل action بيتحقق بنفسه.
- الـ action ما بيرجع كائن Drizzle كامل للمتصفح؛ بيرجع الحقول اللي الواجهة محتاجتها بس.

## 2. قواعد حسب الميزة
| الميزة | القاعدة |
|---|---|
| حالة الطلب | عبر `transitionOrder()` فقط |
| المخزون | عبر `applyStockMovement()` فقط، مع نوع الحركة والسبب (`note`) إلزامي للتعديل اليدوي |
| سعر الصرف | صف جديد بـ `exchange_rates` (ممنوع update)، وبعده `revalidatePath("/", "layout")` |
| مراجعة الإشعار | عبر `reviewReceipt()`؛ والرفض سببه إلزامي |
| الحذف | منتجات وتصنيفات: **أرشفة** (`status = "archived"` / `isActive = false`)، مش حذف |
| الإعدادات | `settings` صف لكل مفتاح، مع `updatedBy` |

## 3. صفحات اللوحة
- Server component بيجيب البيانات، وclient component للفورم أو الجدول.
- الجداول: فلترة وبحث بالـ URL (`searchParams`) حتى الرابط ينحفظ ويتشارك بين الأدمنين، وpagination من السيرفر (25 صف).
- الفورمات: `react-hook-form` + نفس Zod schema تبع الـ action.
- بعد النجاح: toast بالعربي، وبعد الفشل: رسالة الخطأ جنب الحقل أو بأعلى الفورم.
- العمليات اللي ما بترجع (إلغاء طلب، رفض إشعار، أرشفة): dialog تأكيد.
- كل صفحة تحت `app/[locale]/(admin)/admin/` وبتستخدم `requireAdmin()` بالـ layout.

## 4. اختبارات
لكل action جديد بيعدّل بيانات: اختبار integration بيتأكد إنه
- غير الأدمن بيترفض
- التعديل انكتب صح
- سجل التدقيق (history / movements) فيه `admin.id`

## Checklist
- [ ] `requireAdmin()` أول سطر
- [ ] Zod على كل input
- [ ] transaction إذا أكثر من كتابة
- [ ] مين عمل التعديل مسجّل
- [ ] revalidate للوحة وللمتجر
- [ ] بيرجع `ActionResult` عبر `toActionResult`، وكل كود جديد إله `errors.<CODE>`
- [ ] نصوص الواجهة من `messages/ar.json`
