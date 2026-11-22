import "../load-env"; // ⚠️ لازم يضل أول import (بيحدد DATABASE_URL قبل @/db)
import { db } from "@/db";
import { DB_TARGET } from "../load-env";
import { seedContentPages } from "../seed/content-pages";

/**
 * pnpm db:seed:pages — الصفحات القانونية بس (بدون الأدمن وباقي الـ seed، فما بده `ADMIN_*`).
 * لـ production بعد migration 0006: بيضيف الناقص بس وما بيلمس صفحة موجودة.
 */
try {
  console.log(`Seeding content pages (${DB_TARGET})…`);
  console.log(`  content pages: ${await seedContentPages(db)} added`);
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
} finally {
  await db.$client.end();
}
