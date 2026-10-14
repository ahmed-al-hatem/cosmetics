/** نقي (بدون @/db) — الـ guard بيستخدمه، والاختبار بيستورده بدون اتصال */

/** أدمن فعّال: role = admin وما هو محظور (حتى لو الحظر انعمل والجلسة لسا موجودة) */
export function isActiveAdmin(
  user: { role?: string | null; banned?: boolean | null } | null | undefined,
): boolean {
  return user?.role === "admin" && user.banned !== true;
}
