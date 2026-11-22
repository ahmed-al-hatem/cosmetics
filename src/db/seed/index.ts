import "../load-env"; // ⚠️ لازم يضل أول import (بيحدد DATABASE_URL قبل @/db)
import { pathToFileURL } from "node:url";
import { and, eq, inArray, isNull, notInArray, sql } from "drizzle-orm";
import { db, type Executor } from "@/db";
import { scriptEnv } from "@/config/env";
import {
  districts,
  exchangeRates,
  provinces,
  settings,
  shippingRates,
  shippingZones,
  users,
} from "@/db/schema";
import { auth } from "@/lib/auth";
import { DEFAULT_SETTINGS } from "@/features/settings/server/settings";
import { DB_TARGET } from "../load-env";
import { seedContentPages } from "./content-pages";
import turkey from "./data/turkey.json";

/**
 * Seed قابل لإعادة التشغيل: كل خطوة بتضيف الناقص بس، وما بتكتب فوق تعديلات الأدمن.
 * بيشتغل بـ tsx --conditions=react-server حتى يصير "server-only" no-op.
 */

const INITIAL_USD_TO_TRY = "50.0000";

const ISTANBUL = [34];
const MARMARA = [10, 11, 16, 17, 22, 39, 41, 54, 59, 77];

/** شرائح desi مؤقتة (USD cents) — الأدمن بيعدّلها لاحقاً */
const DESI_TIERS = [
  { desiMin: "0", desiMax: "2" },
  { desiMin: "2.01", desiMax: "5" },
  { desiMin: "5.01", desiMax: "10" },
  { desiMin: "10.01", desiMax: null },
] as const;

const ZONES = [
  { name: "إسطنبول", sortOrder: 1, prices: [200, 300, 450, 700] },
  { name: "مرمرة", sortOrder: 2, prices: [250, 375, 550, 850] },
  { name: "باقي تركيا", sortOrder: 3, prices: [300, 450, 650, 1000] },
] as const;

async function seedAdmin(): Promise<string> {
  const email = scriptEnv.ADMIN_EMAIL;
  const password = scriptEnv.ADMIN_PASSWORD;

  let [existing] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(sql`lower(${users.email})`, email));

  if (!existing) {
    // عبر Better Auth حتى ينعمل hash لكلمة السر وصف account صح
    const res = await auth.api.signUpEmail({ body: { email, password, name: "Admin" } });
    existing = { id: res.user.id };
    console.log("  admin: created");
  } else {
    console.log("  admin: exists (password unchanged)");
  }

  await db.update(users).set({ role: "admin" }).where(eq(users.id, existing.id));
  return existing.id;
}

/** الإعدادات: بيضيف المفاتيح الناقصة بس — ما بيكتب فوق تعديلات الأدمن */
export async function seedSettings(executor: Executor) {
  await executor
    .insert(settings)
    .values(Object.entries(DEFAULT_SETTINGS).map(([key, value]) => ({ key, value })))
    .onConflictDoNothing();
}

export async function runSeed() {
  console.log(`Seeding (${DB_TARGET})…`);
  const adminId = await seedAdmin();

  await db.transaction(async (tx) => {
    // الولايات والمناطق
    await tx
      .insert(provinces)
      .values(turkey.provinces.map((p) => ({ id: p.id, name: p.name, nameAr: p.nameAr })))
      .onConflictDoNothing();

    const allDistricts = turkey.provinces.flatMap((p) =>
      p.districts.map((d) => ({ id: d.id, provinceId: p.id, name: d.name })),
    );
    for (let i = 0; i < allDistricts.length; i += 500) {
      await tx
        .insert(districts)
        .values(allDistricts.slice(i, i + 500))
        .onConflictDoNothing();
    }
    console.log(`  provinces: ${turkey.provinces.length}, districts: ${allDistricts.length}`);

    // مناطق الشحن + الشرائح
    const zoneIds: number[] = [];
    for (const zone of ZONES) {
      let [row] = await tx
        .select({ id: shippingZones.id })
        .from(shippingZones)
        .where(eq(shippingZones.name, zone.name));
      if (!row) {
        [row] = await tx
          .insert(shippingZones)
          .values({ name: zone.name, sortOrder: zone.sortOrder })
          .returning({ id: shippingZones.id });
      }
      zoneIds.push(row.id);

      const [hasRates] = await tx
        .select({ id: shippingRates.id })
        .from(shippingRates)
        .where(eq(shippingRates.zoneId, row.id))
        .limit(1);
      if (!hasRates) {
        await tx.insert(shippingRates).values(
          DESI_TIERS.map((tier, i) => ({
            zoneId: row.id,
            ...tier,
            priceUsdCents: zone.prices[i],
          })),
        );
      }
    }

    // ربط الولايات بالمناطق — بس اللي لسا مش مربوطة
    const [istanbulId, marmaraId, restId] = zoneIds;
    const unassigned = isNull(provinces.shippingZoneId);
    await tx
      .update(provinces)
      .set({ shippingZoneId: istanbulId })
      .where(and(unassigned, inArray(provinces.id, ISTANBUL)));
    await tx
      .update(provinces)
      .set({ shippingZoneId: marmaraId })
      .where(and(unassigned, inArray(provinces.id, MARMARA)));
    await tx
      .update(provinces)
      .set({ shippingZoneId: restId })
      .where(and(unassigned, notInArray(provinces.id, [...ISTANBUL, ...MARMARA])));
    console.log("  shipping zones: 3");

    await seedSettings(tx);
    console.log(`  settings: ${Object.keys(DEFAULT_SETTINGS).length} keys`);

    console.log(`  content pages: ${await seedContentPages(tx)} added`);

    // سعر الصرف الابتدائي — بس إذا الجدول فاضي
    const [anyRate] = await tx.select({ id: exchangeRates.id }).from(exchangeRates).limit(1);
    if (!anyRate) {
      await tx.insert(exchangeRates).values({ usdToTry: INITIAL_USD_TO_TRY, createdBy: adminId });
      console.log(`  exchange rate: ${INITIAL_USD_TO_TRY}`);
    } else {
      console.log("  exchange rate: exists");
    }
  });

  console.log("Seed done.");
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  try {
    await runSeed();
  } catch (err) {
    console.error(err);
    process.exitCode = 1;
  } finally {
    await db.$client.end();
  }
}
