---
name: client-state
description: Use when writing client-side state or forms in this store — the cart (Zustand store, hooks, hydration), any react-hook-form form (checkout, admin forms), or UI that calls a server action and shows its ActionResult errors. Covers selectors/useShallow, skipHydration, zodResolver with the action's own schema, and mapping fieldErrors/details back to the UI.
---

# حالة الكلاينت والفورمات

## 1. Zustand — السلة بس
- **store وحيد:** `cartStore` بـ `src/features/cart/store.ts` (`createStore` من `zustand/vanilla` + `persist`). ما في store للـ auth (الجلسة من Better Auth بس)، ولا للفلاتر (بالـ URL)، ولا لتفضيل العملة (كوكي — جلسة الكتالوج).
- **السلة بتخزّن `{ variantId, quantity }` بس.** ممنوع سعر أو اسم أو صورة — الأسعار من `priceCartAction` (السيرفر بيسعّر بنفس منطق `createOrder`).
- **الحدود** من `features/cart/constants.ts` (`CART_MAX_QUANTITY = 20`، `CART_MAX_LINES = 50`)، ونفسها بـ `cartItemsSchema` (اللي `checkoutSchema.items` بيستخدمه).
- **القراءة بالـ hooks بس** (`features/cart/hooks.ts`)، دايماً selector:
  - `useCartItems()`، `useCartCount()` (رقم primitive)، `useCartActions()` (`useShallow` لأنه object).
  - selector جديد بيرجّع object أو array جديد ← لازم `useShallow`، وإلا render لا نهائي.
  - ممنوع `useStore(cartStore)` بدون selector (بيعيد الرسم مع أي تغيير).
- **Hydration:** `persist` بـ `skipHydration: true`، فالسيرفر وأول render بالكلاينت بيشوفوا سلة فاضية. أي مكون بيعرض محتوى السلة:
  ```tsx
  const hydrated = useCartHydrated(); // بيعمل rehydrate مرة وحدة بالتطبيق
  if (!hydrated) return null;         // أو skeleton بنفس المقاس
  ```
- **localStorage بيقدر الزبون يعدّله:** الـ `merge` بالـ persist بيمرّر كل شي عبر `sanitizeItems` (بيشيل التالف، بيدمج المكرر، بيقص الكمية). تغيير شكل التخزين ← زيد `version` واكتب `migrate`.
- **المزامنة مع السيرفر:** بعد `priceCartAction` أو `OUT_OF_STOCK` من `createOrderAction`:
  ```ts
  applyReduced(result.data.reduced, result.data.unavailable);  // priceCart (نجاح)
  applyReduced(result.details.outOfStock);                      // createOrder: OUT_OF_STOCK
  applyReduced([], result.details.unavailable);                 // createOrder: PRODUCT_UNAVAILABLE
  ```
  وبعدها رسالة للزبون (من `messages/ar.json`).
- **الاختبار:** `createCartStore(() => memoryStorage)` ببيئة node (بدون jsdom) — شوف `store.test.ts`.

## 2. react-hook-form + Zod
- **نفس الـ schema تبع الـ action** (`features/<domain>/schemas.ts`)، ما في schema تانية للفورم:
  ```tsx
  "use client";
  import { useForm } from "react-hook-form";
  import { zodResolver } from "@hookform/resolvers/zod";
  import { checkoutSchema, type CheckoutFormInput, type CheckoutInput } from "@/features/checkout/schemas";

  const form = useForm<CheckoutFormInput, unknown, CheckoutInput>({
    resolver: zodResolver(checkoutSchema),
    defaultValues: { ... },
  });
  ```
  `z.input` لقيم الفورم (قبل التحويل: الهاتف كما كتبه الزبون)، و `z.output` للي بيوصل `onSubmit` (E.164، الـ defaults).
- **الـ action بيتحقق مرة تانية** (`safeParse(raw)`) — تحقق الكلاينت للـ UX بس.
- **رسائل Zod:** الـ schema بيستورد `@/i18n/zod` (عربي). الرسائل المخصصة مفاتيح (`invalid_phone`) ← `t(\`validation.${message}\`)` من `messages/ar.json`.
- **أرقام بالفورم:** `valueAsNumber` أو `z.coerce` — الـ select والـ input بيرجّعوا string.
- حقول الهاتف/IBAN/الإيميل `dir="ltr"` (rtl-ui §3).

## 3. عرض نتيجة الـ action
`ActionResult` = `{ ok: true, data }` أو `{ ok: false, code, fieldErrors?, details? }`:
```tsx
const result = await createOrderAction(values);
if (!result.ok) {
  // أخطاء الحقول: { "customer.phone": رسالة } — المسار منقّط بنفس أسماء react-hook-form.
  // الرسالة إما نص Zod العربي، أو مفتاح مخصص (invalid_*) بيترجم من validation.*
  for (const [path, message] of Object.entries(result.fieldErrors ?? {})) {
    form.setError(path as FieldPath<CheckoutFormInput>, {
      message: message.startsWith("invalid_") ? t(`validation.${message}`) : message,
    });
  }
  // رسالة عامة: errors.<CODE> من ar.json (كل كود إله ترجمة — errors.test.ts بيتأكد)
  form.setError("root", { message: t(`errors.${result.code}`) });
  return;
}
```
- `UNKNOWN` ← رسالة عامة بس؛ التفاصيل بلوغ السيرفر.
- `details` للبيانات المنظمة (مثلاً `OUT_OF_STOCK.details.outOfStock`) — مش نص للعرض.
- زر الإرسال: `disabled={form.formState.isSubmitting}`. الـ checkout: `idempotencyKey` بيتولّد مرة لكل محاولة (`crypto.randomUUID()` بـ `useState`) — إعادة الضغط بترجع نفس الطلب.

## Checklist
- [ ] ما في سعر/اسم بالـ store
- [ ] كل `useStore` إله selector، و `useShallow` لأي object/array جديد
- [ ] المكون اللي بيعرض السلة بيستنى `useCartHydrated()`
- [ ] الفورم بـ `zodResolver(<schema الـ action>)` و `useForm<z.input, unknown, z.output>`
- [ ] `fieldErrors` ← `setError`، و `errors.<CODE>` للرسالة العامة
