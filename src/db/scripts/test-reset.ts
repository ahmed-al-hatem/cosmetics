// ⚠️ لازم يكون قبل load-env: الـ imports بتتنفّذ بالترتيب
import "./target-test";
import "../load-env";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { serverEnv } from "@/config/env";
import { assertSafeTestTarget } from "../load-env";
import { runSeed } from "../seed";
import { runMigrations } from "./migrate";

/**
 * يمسح schemas الـ public و drizzle على branch الـ test، وبعدين migrate + seed.
 * ما بيعمل reset للـ branch من production (حتى ما تنسخ بيانات زبائن حقيقية).
 */
try {
  // فحص تاني صريح قبل أي شي مدمّر (load-env بيفحص كمان)
  if (serverEnv.DATABASE_URL !== assertSafeTestTarget()) {
    throw new Error("DATABASE_URL is not the test target — aborting.");
  }

  console.log("Resetting test branch…");
  await db.execute(sql`DROP SCHEMA IF EXISTS drizzle CASCADE`);
  await db.execute(sql`DROP SCHEMA IF EXISTS public CASCADE`);
  await db.execute(sql`CREATE SCHEMA public`);

  await runMigrations();
  console.log("Migrations applied.");
  await runSeed();
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
} finally {
  await db.$client.end();
}
