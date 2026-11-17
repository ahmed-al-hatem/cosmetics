import { isTrackingToken } from "./track";

/**
 * «آخر طلب من هذا الجهاز» (`/track`): توكن صفحة الطلب بـ localStorage — قرار المالك (2026-11-17)،
 * برا قاعدة «Zustand للسلة بس» لأنه قيمة وحدة ما بتحتاج store. بينكتب بعد نجاح الـ checkout أو
 * التتبّع؛ الرقم والإجمالي والحالة بتنقرأ من السيرفر بالتوكن (الحالة بتتغيّر).
 * كل وصول بـ try/catch: التخزين ممكن يكون ممنوع (وضع خاص، إعدادات المتصفح).
 */
const KEY = "sam:last-order";

export function readLastOrderToken(): string | null {
  try {
    const value = window.localStorage.getItem(KEY);
    return isTrackingToken(value) ? value : null;
  } catch {
    return null;
  }
}

export function saveLastOrderToken(token: string) {
  try {
    window.localStorage.setItem(KEY, token);
  } catch {
    // ما في تخزين ← ما في بطاقة، والتتبّع بالرقم والهاتف بيضل شغّال
  }
}

export function clearLastOrderToken() {
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    // نفس الشي
  }
}
