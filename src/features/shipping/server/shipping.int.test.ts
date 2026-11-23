import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { provinces, shippingRates, shippingZones, users } from "@/db/schema";
import { createTestUser } from "@/test/fixtures";
import type { ShippingFormInput } from "../schemas";

/**
 * جدول الشحن باللوحة على Neon branch الـ test. الجدول مشترك مع باقي الاختبارات (الطلبات)، فبنحفظه
 * قبل وبنرجّعه كما كان بعد.
 */
const session = vi.hoisted(() => ({ current: null as unknown }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/cache", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/cache")>()),
  updateTag: vi.fn(),
  unstable_cache: <T>(fn: T) => fn,
}));
vi.mock("@/i18n/navigation", () => ({ getPathname: vi.fn(), redirect: vi.fn() }));
vi.mock("next-intl/server", () => ({ getLocale: vi.fn() }));
vi.mock("@/lib/auth", () => ({
  auth: { api: { getSession: async () => session.current } },
}));

const { saveShippingAction } = await import("./actions");
const { loadShippingPage } = await import("./shipping");
const { quoteShipping } = await import("@/features/orders/server/pricing");

let admin: string;
let customer: string;
let original: ShippingFormInput;

async function loginAs(userId: string | null) {
  if (!userId) {
    session.current = null;
    return;
  }
  const [user] = await db.select().from(users).where(eq(users.id, userId));
  session.current = { user, session: { id: "s", userId } };
}

/** الصفحة كما انقرت ← مدخل الفورم */
async function currentForm(): Promise<ShippingFormInput> {
  const page = await loadShippingPage();
  return {
    limits: page.limits.map((value) => ({ value })),
    zones: page.zones.map((z) => ({ ...z })),
  };
}

const zoneOf = async (provinceId: number) =>
  (
    await db
      .select({ zoneId: provinces.shippingZoneId })
      .from(provinces)
      .where(eq(provinces.id, provinceId))
  )[0]?.zoneId ?? null;

beforeAll(async () => {
  [admin, customer] = await Promise.all([createTestUser(), createTestUser("customer")]);
  original = await currentForm();
  expect(original.zones.length).toBeGreaterThan(0);
});

afterAll(async () => {
  // رجّع الجدول كما كان (نفس المناطق بأرقامها — ما انحذف منها شي؛ منطقة الاختبار بتنحذف)
  await loginAs(admin);
  const restore = await saveShippingAction(original);
  expect(restore.ok).toBe(true);
  await db.delete(users).where(inArray(users.id, [admin, customer]));
});

beforeEach(() => loginAs(admin));

describe("الصلاحيات", () => {
  it.each([
    ["بدون جلسة", () => null, "UNAUTHORIZED"],
    ["زبون", () => customer, "FORBIDDEN"],
  ])("%s ← مرفوض وما بيتغيّر شي", async (_label, who, code) => {
    await loginAs(who());
    const before = await db.select().from(shippingRates);
    const form = await currentForm();
    form.zones[0]!.prices = form.zones[0]!.prices.map(() => "999");
    expect(await saveShippingAction(form)).toMatchObject({ ok: false, code });
    expect(await db.select().from(shippingRates)).toEqual(before);
  });
});

describe("الحفظ", () => {
  it("شرائح جديدة + منطقة جديدة + نقل ولاية ← الأسعار والربط انكتبوا، و quoteShipping بيستعملهم", async () => {
    const form = await currentForm();
    const first = form.zones[0]!;
    // ولاية من غير أول منطقة بتنتقل لمنطقة جديدة
    const donor = form.zones.find((z) => z !== first && z.provinceIds.length > 0) ?? first;
    const moved = donor.provinceIds[0]!;
    donor.provinceIds = donor.provinceIds.filter((id) => id !== moved);

    const next: ShippingFormInput = {
      limits: [{ value: "3" }, { value: "8.5" }],
      zones: [
        ...form.zones.map((z) => ({ ...z, prices: ["1", "2", "3"] })),
        { name: "منطقة اختبار", prices: ["4", "5.25", "6"], provinceIds: [moved] },
      ],
    };
    const result = await saveShippingAction(next);
    expect(result).toEqual({ ok: true, data: undefined });

    const page = await loadShippingPage();
    expect(page.limits).toEqual(["3", "8.5"]);
    const created = page.zones.find((z) => z.name === "منطقة اختبار")!;
    expect(created.prices).toEqual(["4.00", "5.25", "6.00"]);
    expect(created.provinceIds).toEqual([moved]);
    expect(await zoneOf(moved)).toBe(created.id);

    const rows = await db.select().from(shippingRates).where(eq(shippingRates.zoneId, created.id));
    expect(
      rows
        .map((r) => [r.desiMin, r.desiMax, r.priceUsdCents])
        .sort((a, b) => Number(a[0]) - Number(b[0])),
    ).toEqual([
      ["0.00", "3.00", 400],
      ["3.01", "8.50", 525],
      ["8.51", null, 600],
    ]);

    // التسعير الحقيقي (السلة/الـ checkout/الطلب): 5 desi ← الشريحة التانية
    const quote = await quoteShipping(db, {
      lines: [{ desi: 5, quantity: 1 }],
      subtotalUsdCents: 100,
      zoneId: created.id,
      shipping: { mode: "table", defaultDesi: 1, freeShippingThresholdUsdCents: null },
      rate: "40.0000",
    });
    expect(quote.shippingUsdCents).toBe(525);
    expect(quote.shippingTry).toBe(210);
  });

  it("حذف منطقة: ولاياتها لازم تنتقل؛ إذا لا ← SHIPPING_PROVINCES_MISSING وما بيتغيّر شي", async () => {
    const form = await currentForm();
    const test = form.zones.find((z) => z.name === "منطقة اختبار")!;
    const without = { ...form, zones: form.zones.filter((z) => z !== test) };

    const missing = await saveShippingAction(without);
    expect(missing).toMatchObject({
      ok: false,
      code: "SHIPPING_PROVINCES_MISSING",
      details: { count: test.provinceIds.length },
    });
    expect(await zoneOf(test.provinceIds[0]!)).toBe(test.id);

    without.zones[0]!.provinceIds.push(...test.provinceIds);
    expect(await saveShippingAction(without)).toEqual({ ok: true, data: undefined });
    const [gone] = await db.select().from(shippingZones).where(eq(shippingZones.id, test.id!));
    expect(gone).toBeUndefined();
    expect(await zoneOf(test.provinceIds[0]!)).toBe(without.zones[0]!.id);
  });

  it("منطقة انحذفت من أدمن تاني ← SHIPPING_ZONE_NOT_FOUND", async () => {
    const form = await currentForm();
    form.zones[0]!.id = 999_999;
    expect(await saveShippingAction(form)).toMatchObject({
      ok: false,
      code: "SHIPPING_ZONE_NOT_FOUND",
    });
  });

  it("فورم غلط (حدود نازلة) ← INVALID_INPUT مع الحقل", async () => {
    const form = await currentForm();
    const result = await saveShippingAction({
      ...form,
      limits: [{ value: "5" }, { value: "2" }],
      zones: form.zones.map((z) => ({ ...z, prices: ["1", "1", "1"] })),
    });
    expect(result).toMatchObject({
      ok: false,
      code: "INVALID_INPUT",
      fieldErrors: { "limits.1.value": "invalid_desi_order" },
    });
  });
});
