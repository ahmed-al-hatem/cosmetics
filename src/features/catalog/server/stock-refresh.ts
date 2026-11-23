import "server-only";
import { revalidateTag } from "next/cache";
import { tags } from "@/config/cache-tags";

/**
 * المتاح تغيّر من طلب (إنشاء، إلغاء، انتهاء مهلة، إرجاع للرف) ← صفحات الكتالوج (المنتج: متوفر /
 * كمية محدودة / نفد، والقوائم: علم «نفد») بتتجدّد. قبل كانت تستنى لحد ساعة (`CATALOG_CACHE_SECONDS`).
 *
 * `revalidateTag(…, "max")` (stale-while-revalidate) حتى من جوا server action، مش `updateTag`:
 * الزبون اللي طلب ما بيحتاج يشوف الكتالوج الجديد بنفس اللحظة، فالزائر الجاي بياخد الصفحة القديمة
 * فوراً وهي بتتجدّد بالخلفية — بدون ما طلب واحد يبطّئ أول زيارة لكل صفحات المتجر. الطلب نفسه
 * محمي بالسيرفر (`createOrder` بيقفل المخزون)، فصفحة قديمة ما بتبيع أكتر من الموجود.
 */
export function refreshCatalogStock(): void {
  revalidateTag(tags.catalog, "max");
}
