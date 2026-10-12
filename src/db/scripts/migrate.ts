import "../load-env"; // ⚠️ لازم يضل أول import (بيحدد DATABASE_URL قبل @/db)
import { pathToFileURL } from "node:url";
import { migrate } from "drizzle-orm/neon-serverless/migrator";
import { db, type DB } from "@/db";
import { DB_TARGET } from "../load-env";

/** نفس الـ migrator لـ production و test (db:migrate و db:test:reset) */
export async function runMigrations(database: DB = db) {
  await migrate(database, { migrationsFolder: "./drizzle" });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  try {
    console.log(`Migrating (${DB_TARGET})…`);
    await runMigrations();
    console.log("Migrations applied.");
  } catch (err) {
    console.error(err);
    process.exitCode = 1;
  } finally {
    await db.$client.end();
  }
}
