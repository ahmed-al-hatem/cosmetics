/** ثوابت صور المنتجات (نقي — الواجهة بتستخدمها للتحقق قبل الرفع) */

/** 4MB: Vercel بيرفض أي request فوق ~4.5MB قبل ما يوصل لـ sharp. الواجهة بتصغّر الصورة قبل الرفع */
export const PRODUCT_IMAGE_MAX_BYTES = 4 * 1024 * 1024;

/** أكبر بُعد بعد المعالجة (عرض أو ارتفاع) */
export const PRODUCT_IMAGE_MAX_DIMENSION = 1600;
