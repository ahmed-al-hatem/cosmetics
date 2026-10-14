import "server-only";
import { sql } from "drizzle-orm";
import { db, type Executor } from "@/db";
import { settings, type StoreProfile } from "@/db/schema";

/**
 * بيكتب store_profile كامل (مش دمج جزئي) مع مين عدّله. الصلاحية والتحقق بالـ action.
 * الكاش (tag settings) بيلغيه الـ action بـ updateTag.
 */
export async function updateStoreProfile(
  adminId: string,
  profile: StoreProfile,
  executor: Executor = db,
): Promise<void> {
  await executor
    .insert(settings)
    .values({ key: "store_profile", value: profile, updatedBy: adminId })
    .onConflictDoUpdate({
      target: settings.key,
      set: { value: profile, updatedBy: adminId, updatedAt: sql`now()` },
    });
}
