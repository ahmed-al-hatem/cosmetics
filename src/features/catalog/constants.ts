/** ثوابت صور المنتجات (نقي — الواجهة بتستخدمها للتحقق قبل الرفع) */

/** 4MB: Vercel بيرفض أي request فوق ~4.5MB قبل ما يوصل لـ sharp. الواجهة بتصغّر الصورة قبل الرفع */
export const PRODUCT_IMAGE_MAX_BYTES = 4 * 1024 * 1024;

/** أكبر بُعد بعد المعالجة (عرض أو ارتفاع) */
export const PRODUCT_IMAGE_MAX_DIMENSION = 1600;

/** جودة نسخ الصور المصغّرة (WebP) — نفس جودة الأصلية */
export const VARIANT_QUALITY = 80;

/** جهد ضغط WebP للنسخ: 6 = الأعلى بـ sharp (أبطأ وأصغر). إذا صار بطيء، 4 تغيير ثابت واحد */
export const VARIANT_EFFORT = 6;

/**
 * cron النسخ الناقصة (#5): الوقت اللي بياخد فيه صور جديدة. حد الـ function على Vercel 300 ثانية،
 * فـ 60 ثانية احتياط للصور اللي عم تنعمل لحظتها وللرد. بعده بيوقف وبيرجّع `remaining: true`
 */
export const VARIANT_FILL_BUDGET_MS = 240_000;

/** كم صورة أصلية بتنعالج بنفس الوقت بالـ cron (كل وحدة صورة 1600px بالذاكرة) */
export const VARIANT_FILL_CONCURRENCY = 2;
