import { z } from "zod";

/**
 * رسائل Zod بالعربي (locale مدمج بـ Zod 4). بيتستورد كـ side effect بأول كل `schemas.ts`،
 * فبيشتغل بالسيرفر والكلاينت. الرسائل المخصصة (`invalid_phone`...) مفاتيح بتترجمها
 * الواجهة من `validation.*` بـ messages/ar.json.
 */
z.config(z.locales.ar());
