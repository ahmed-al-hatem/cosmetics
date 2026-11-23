import { z } from "zod";
import ar from "zod/v4/locales/ar.js";

/**
 * رسائل Zod بالعربي (locale مدمج بـ Zod 4). بيتستورد كـ side effect بأول كل `schemas.ts`،
 * فبيشتغل بالسيرفر والكلاينت. الرسائل المخصصة (`invalid_phone`...) مفاتيح بتترجمها
 * الواجهة من `validation.*` بـ messages/ar.json.
 *
 * - الـ locale من ملفه لحاله: `z.locales.ar()` كان بيجيب كل لغات Zod لحزمة المتصفح (~350KB).
 * - `jitless`: Zod بيجرّب `Function("")` بأول parse حتى يبني validators أسرع بـ eval — هاد كان
 *   تقرير `unsafe-eval` الوحيد بالـ CSP (الـ checkout، التتبّع، الدخول). بدون eval بيضل يشتغل
 *   (المسار العادي)، والفورمات صغيرة فما في فرق سرعة.
 */
z.config(ar());
z.config({ jitless: true });
