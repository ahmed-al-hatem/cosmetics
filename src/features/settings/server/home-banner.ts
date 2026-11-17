import "server-only";
import { sql } from "drizzle-orm";
import { db, type Executor } from "@/db";
import { settings, type HomeBanner } from "@/db/schema";

/**
 * بيكتب home_banner كامل مع مين عدّله. الصلاحية والتحقق بالـ action، والكاش (tag settings)
 * بيلغيه الـ action بـ updateTag — الرئيسية بتورث الـ tag من `getHomeBannerSetting`.
 */
export async function updateHomeBanner(
  adminId: string,
  banner: HomeBanner,
  executor: Executor = db,
): Promise<void> {
  await executor
    .insert(settings)
    .values({ key: "home_banner", value: banner, updatedBy: adminId })
    .onConflictDoUpdate({
      target: settings.key,
      set: { value: banner, updatedBy: adminId, updatedAt: sql`now()` },
    });
}
