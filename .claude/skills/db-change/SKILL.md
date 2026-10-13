---
name: db-change
description: Use whenever a task needs to change src/db/schema.ts (new table, column, index, enum value or constraint). Walks through the safe order — schema, migration, seed, tests on the Neon test branch — and the rules for changes that touch money or inventory.
---

# تعديل قاعدة البيانات

`schema.ts` هو مصدر الحقيقة الوحيد. أي تعديل بيمشي بهالترتيب بالضبط، وما بتنتقل لخطوة قبل ما تنجح اللي قبلها.

## قبل ما تبدأ — اسألني إذا التعديل:
- بيحذف أو بيغيّر اسم عمود أو جدول فيه بيانات
- بيغيّر نوع عمود مال (`*UsdCents`, `*Try`, `exchangeRate`)
- بيلمس `stockOnHand` / `stockReserved` أو `stock_movements`
- بيشيل أو بيرخّي أي CHECK constraint

هاي التعديلات ما بترجع بسهولة، فبدها موافقتي على الخطة.

## الخطوات
1. **عدّل `src/db/schema.ts`**
   - عمود جديد على جدول فيه بيانات: إما `.default(...)` أو nullable. `notNull()` بدون default بيفشل.
   - قيمة enum جديدة: بتنضاف بآخر القائمة.
   - كل FK جديد إله `index`.
   - مال = integer (سنت أو ليرة صحيحة). ممنوع `real` / `doublePrecision`.

2. **ولّد الـ migration**
   ```bash
   pnpm db:generate
   ```
   - افتح ملف الـ SQL واقرأه. إذا فيه `DROP` ما توقعته — وقّف واسألني.
   - ممنوع تعديل migration قديم موجود بـ git. غلطت؟ اعمل migration جديدة بتصحح.
   - تغيير بيحتاج نقل بيانات (backfill): `drizzle-kit generate --custom` واكتب الـ SQL يدوياً.

3. **طبّق على branch الاختبار أولاً**
   ```bash
   pnpm db:test:reset
   ```

4. **حدّث الـ seed** إذا الجدول أو العمود الجديد إله قيم افتراضية. والـ seed لازم يضل idempotent.

5. **حدّث الأنواع والكود المتأثر**
   ```bash
   pnpm typecheck
   ```
   وإذا التعديل على `StoreSettings`: حدّث `DEFAULT_SETTINGS` بـ `src/features/settings/server/settings.ts`.

6. **الاختبارات**
   ```bash
   pnpm test
   ```
   تعديل بيلمس الطلبات أو المخزون أو المال = اختبار integration جديد على الأقل.

7. **طبّق على production** (Neon branch) — بس بعد ما أوافق:
   ```bash
   pnpm db:migrate
   ```

8. **حدّث `CLAUDE.md`** إذا التعديل غيّر قاعدة عمل (مثلاً حالة طلب جديدة أو نوع حركة مخزون جديد).

9. **commit** فيه: schema.ts + ملف الـ migration + أي seed أو كود تأثر — كلهم بنفس الـ commit.

## أخطاء شائعة بـ Drizzle + Neon
- `neon-http` ما بيدعم transactions — دايماً `@/db` (neon-serverless Pool).
- `numeric` بيرجع **string**، مش number. حوّل بـ `Number()` بس للعرض، والحساب بالمال بيصير بـ integer.
- `generatedAlwaysAsIdentity` ما بينبعت بالـ insert.
- CHECK constraint جديد على جدول فيه بيانات مخالفة بيفشل الـ migration — صحّح البيانات بنفس الـ migration قبله.
