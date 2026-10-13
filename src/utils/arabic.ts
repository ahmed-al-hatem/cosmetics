/** معالجة النص العربي: تطبيع للبحث، و slugs للروابط */

// التشكيل (فتحة، ضمة، كسرة، شدّة، سكون، تنوين...) + الألف الخنجرية
const DIACRITICS = /[ً-ٰٟۖ-ۭ]/g;
const TATWEEL = /ـ/g;

/** ٠-٩ (عربي) و ۰-۹ (فارسي) ← 0-9 */
function latinDigits(text: string): string {
  return text.replace(/[٠-٩۰-۹]/g, (d) => String(d.charCodeAt(0) % 16));
}

/**
 * للبحث والمقارنة بس (مش للعرض): أ/إ/آ ← ا، ة ← ه، ى ← ي، بدون تشكيل أو تطويل،
 * أرقام لاتينية، lowercase للاتيني، ومسافات موحّدة.
 * "مُرَطِّـبٌ لِلْبَشَرَة" و "مرطب للبشره" بيطلعوا نفس الشي.
 */
export function normalizeArabic(text: string): string {
  return latinDigits(text)
    .replace(DIACRITICS, "")
    .replace(TATWEEL, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * slug للروابط: حروف (عربي أو لاتيني) وأرقام وشرطات بس.
 * ما بيطبّع الحروف (ة بتضل ة) حتى الرابط يتقرا متل الاسم: "عناية بالبشرة" ← "عناية-بالبشرة".
 */
export function slugifyArabic(text: string): string {
  return latinDigits(text)
    .normalize("NFC")
    .replace(DIACRITICS, "")
    .replace(TATWEEL, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "");
}
