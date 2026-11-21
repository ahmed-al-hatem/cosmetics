import "@/db/load-env"; // ⚠️ لازم يضل أول import (بيحدد DATABASE_URL قبل @/db)
/**
 * جاهزية الإطلاق (المرحلة 9): pnpm launch:ready
 *
 * بيقرأ DB الـ production (أو test مع DB_TARGET=test) جوّا transaction `read only` — ما بيكتب
 * ولا شي — وبيفحص النصوص القانونية بـ content/legal/ar. القواعد بـ ./launch/checks.ts.
 * ✗ = لازم ينصلح قبل الإطلاق، ! = تحذير. الخروج 1 إذا في ✗.
 */

import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { and, count, desc, eq, isNull, like, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { DB_TARGET } from "@/db/load-env";
import {
  bankAccounts,
  exchangeRates,
  products,
  provinces,
  rateLimits,
  shippingRates,
  users,
} from "@/db/schema";
import { getSettings } from "@/features/settings/server/settings";
import journal from "../../drizzle/meta/_journal.json";
import {
  evaluateReadiness,
  formatChecks,
  isPlaceholderLegalDoc,
  summarize,
  type ReadinessSnapshot,
} from "./launch/checks";

async function placeholderLegalDocs(): Promise<string[]> {
  const dir = path.join(process.cwd(), "content", "legal", "ar");
  const files = (await readdir(dir)).filter((f) => f.endsWith(".md"));
  const out: string[] = [];
  for (const f of files) {
    if (isPlaceholderLegalDoc(await readFile(path.join(dir, f), "utf8"))) out.push(f);
  }
  return out;
}

async function readSnapshot(): Promise<ReadinessSnapshot> {
  return db.transaction(
    async (tx) => {
      const n = async (q: Promise<{ n: number }[]>) => (await q)[0]?.n ?? 0;

      // جدول drizzle-kit (schema drizzle) — صف لكل migration مطبّقة
      const applied = await tx.execute<{ n: number }>(
        sql`select count(*)::int as n from drizzle.__drizzle_migrations`,
      );
      const s = await getSettings(tx);
      const [rate] = await tx
        .select({ usdToTry: exchangeRates.usdToTry, createdAt: exchangeRates.createdAt })
        .from(exchangeRates)
        .orderBy(desc(exchangeRates.createdAt))
        .limit(1);

      const p = s.store_profile;
      return {
        migrations: { applied: applied.rows[0]?.n ?? 0, expected: journal.entries.length },
        activeAdmins: await n(
          tx
            .select({ n: count() })
            .from(users)
            .where(and(eq(users.role, "admin"), or(isNull(users.banned), eq(users.banned, false)))),
        ),
        exchangeRate: rate ?? null,
        storeProfile: {
          name: p.name.ar ?? "",
          phone: p.phone,
          whatsapp: p.whatsapp,
          email: p.email,
          address: p.address.ar ?? "",
        },
        paymentMethods: s.payment_methods,
        activeBankAccounts: await n(
          tx.select({ n: count() }).from(bankAccounts).where(eq(bankAccounts.isActive, true)),
        ),
        telegramChatId: s.telegram.chatId,
        shippingRates: await n(tx.select({ n: count() }).from(shippingRates)),
        provincesWithoutZone: await n(
          tx.select({ n: count() }).from(provinces).where(isNull(provinces.shippingZoneId)),
        ),
        activeProducts: await n(
          tx.select({ n: count() }).from(products).where(eq(products.status, "active")),
        ),
        rateLimitKeys: {
          total: await n(tx.select({ n: count() }).from(rateLimits)),
          noTrustedIp: await n(
            tx
              .select({ n: count() })
              .from(rateLimits)
              .where(
                or(like(rateLimits.key, "%no-trusted-ip%"), eq(rateLimits.key, "track:unknown")),
              ),
          ),
        },
        placeholderLegalDocs: await placeholderLegalDocs(),
      };
    },
    { accessMode: "read only" },
  );
}

try {
  console.log(`Launch readiness (${DB_TARGET} database, read-only)\n`);
  const checks = evaluateReadiness(await readSnapshot(), new Date());
  console.log(formatChecks(checks));
  const { failed, warnings } = summarize(checks);
  console.log(`\n${failed} to fix, ${warnings} warnings`);
  process.exitCode = failed ? 1 : 0;
} catch (e) {
  // بدون connection string: رسالة الخطأ بس
  console.error("launch:ready failed:", e instanceof Error ? e.message.slice(0, 300) : e);
  process.exitCode = 1;
} finally {
  await db.$client.end();
}
