import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { productVariants, stockBatches, stockMovements, users } from "@/db/schema";
import type { StockAdjustFormInput } from "@/features/inventory/schemas";
import { applyStockMovement } from "@/features/inventory/server/movements";
import { cleanup, createCatalog, createTestUser, getStock, type Catalog } from "@/test/fixtures";

/**
 * المخزون باللوحة: الجلسة وهمية، والكتابة حقيقية على Neon branch الـ test. الـ revalidate مراقَب.
 */
const session = vi.hoisted(() => ({ current: null as unknown }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/cache", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/cache")>()),
  updateTag: vi.fn(),
  unstable_cache: <T>(fn: T) => fn,
}));
vi.mock("@/i18n/revalidate", () => ({
  revalidateLocalePath: vi.fn(),
  revalidateAllPages: vi.fn(),
}));
vi.mock("@/i18n/navigation", () => ({ getPathname: vi.fn(), redirect: vi.fn() }));
vi.mock("next-intl/server", () => ({ getLocale: vi.fn() }));
vi.mock("@/lib/auth", () => ({
  auth: { api: { getSession: async () => session.current } },
}));

const { updateTag } = await import("next/cache");
const { revalidateLocalePath } = await import("@/i18n/revalidate");
const { adjustStockAction, setBatchDepletedAction } = await import("./actions");
const { countLowStock, loadInventoryPage } = await import("./inventory");
const { getSettings } = await import("@/features/settings/server/settings");

let admin: string;
let bannedAdmin: string;
let customer: string;
let catalog: Catalog;
let variantId: number;
let lowVariantId: number;
let thresholdVariantId: number;
let defaultThreshold: number;

async function loginAs(userId: string | null) {
  if (!userId) {
    session.current = null;
    return;
  }
  const [user] = await db.select().from(users).where(eq(users.id, userId));
  session.current = { user, session: { id: "s", userId } };
}

const input = (overrides: Partial<StockAdjustFormInput> = {}): StockAdjustFormInput => ({
  variantId,
  type: "restock",
  quantity: "12",
  note: "وصول شحنة من المورد",
  ...overrides,
});

async function lastMovement(id: number) {
  const [m] = await db
    .select()
    .from(stockMovements)
    .where(eq(stockMovements.variantId, id))
    .orderBy(desc(stockMovements.id))
    .limit(1);
  return m;
}

beforeAll(async () => {
  [admin, bannedAdmin, customer] = await Promise.all([
    createTestUser("admin"),
    createTestUser("admin", { banned: true }),
    createTestUser("customer"),
  ]);
  defaultThreshold = (await getSettings()).inventory.defaultLowStockThreshold;
  // [0] مخزون وفير، [1] تحت الحد الافتراضي، [2] فوق الافتراضي بس تحت حدّه الخاص
  catalog = await createCatalog([
    { stock: 50 },
    { stock: defaultThreshold },
    { stock: defaultThreshold + 2 },
  ]);
  [variantId, lowVariantId, thresholdVariantId] = catalog.variantIds;
  await db
    .update(productVariants)
    .set({ lowStockThreshold: defaultThreshold + 5 })
    .where(eq(productVariants.id, thresholdVariantId));
  // 5 قطع محجوزة لطلب على الحجم الأول
  await db.transaction((tx) =>
    applyStockMovement(tx, { variantId, type: "order_reserved", reservedDelta: 5 }),
  );
});

afterAll(async () => {
  await cleanup([catalog], [admin, bannedAdmin, customer]);
});

beforeEach(async () => {
  vi.mocked(updateTag).mockClear();
  vi.mocked(revalidateLocalePath).mockClear();
  await loginAs(admin);
});

describe("adjustStockAction", () => {
  it.each([
    ["بدون جلسة", null, "UNAUTHORIZED"],
    ["زبون", "customer", "FORBIDDEN"],
    ["أدمن محظور", "banned", "FORBIDDEN"],
  ] as const)("%s ← مرفوض وما بينكتب شي", async (_, who, code) => {
    await loginAs(who === null ? null : who === "customer" ? customer : bannedAdmin);
    const before = await getStock(variantId);
    const result = await adjustStockAction(input());
    expect(result).toMatchObject({ ok: false, code });
    expect(await getStock(variantId)).toEqual(before);
  });

  it("توريد ← الموجود بيزيد وحركة باسم الأدمن وسببه، والمتجر بيتجدّد", async () => {
    const before = await getStock(variantId);
    const result = await adjustStockAction(input());
    expect(result).toEqual({
      ok: true,
      data: { onHand: before.onHand + 12, reserved: before.reserved },
    });
    const m = await lastMovement(variantId);
    expect(m).toMatchObject({
      type: "restock",
      onHandDelta: 12,
      reservedDelta: 0,
      onHandAfter: before.onHand + 12,
      createdBy: admin,
      note: "وصول شحنة من المورد",
    });
    expect(updateTag).toHaveBeenCalledWith("catalog");
    expect(revalidateLocalePath).toHaveBeenCalledWith(expect.stringMatching(/^\/products\/test-/));
  });

  it("تالف بالسالب ← الموجود بينقص", async () => {
    const before = await getStock(variantId);
    const result = await adjustStockAction(
      input({ type: "damaged", quantity: "-2", note: "عبوة مكسورة" }),
    );
    expect(result.ok).toBe(true);
    expect((await getStock(variantId)).onHand).toBe(before.onHand - 2);
    expect(await lastMovement(variantId)).toMatchObject({ type: "damaged", onHandDelta: -2 });
  });

  it("تحت المحجوز ← STOCK_BELOW_RESERVED وما بينكتب شي", async () => {
    const before = await getStock(variantId);
    const movesBefore = await lastMovement(variantId);
    const drop = before.onHand - before.reserved + 1;
    const result = await adjustStockAction(
      input({ type: "count_adjustment", quantity: `-${drop}`, note: "جرد آخر الشهر" }),
    );
    expect(result).toMatchObject({
      ok: false,
      code: "STOCK_BELOW_RESERVED",
      details: { reserved: before.reserved, onHand: before.onHand },
    });
    expect(await getStock(variantId)).toEqual(before);
    expect((await lastMovement(variantId)).id).toBe(movesBefore.id);
  });

  it("للمحجوز بالضبط ← مسموح (المتاح صفر)", async () => {
    const before = await getStock(variantId);
    const result = await adjustStockAction(
      input({
        type: "count_adjustment",
        quantity: String(before.reserved - before.onHand),
        note: "جرد",
      }),
    );
    expect(result).toMatchObject({ ok: true, data: { onHand: before.reserved } });
    // رجّع المخزون للاختبارات اللي بعدها
    await adjustStockAction(input({ quantity: "40" }));
  });

  it.each([
    ["توريد بالسالب", { type: "restock", quantity: "-3" }, "quantity"],
    ["بيع بالمحل بالموجب", { type: "store_sale", quantity: "3" }, "quantity"],
    ["صفر", { quantity: "0" }, "quantity"],
    ["مش رقم", { quantity: "3.5" }, "quantity"],
    ["بدون سبب", { note: "  " }, "note"],
  ] as const)("%s ← INVALID_INPUT على الحقل", async (_, overrides, field) => {
    const before = await getStock(variantId);
    const result = await adjustStockAction(input(overrides));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe("INVALID_INPUT");
    expect(result.fieldErrors).toHaveProperty(field);
    expect(await getStock(variantId)).toEqual(before);
  });

  it("حجم مش موجود ← VARIANT_NOT_FOUND", async () => {
    const result = await adjustStockAction(input({ variantId: 2_000_000_000 }));
    expect(result).toMatchObject({ ok: false, code: "VARIANT_NOT_FOUND" });
  });
});

describe("loadInventoryPage", () => {
  it("يحتاج تعبئة: حد الحجم الخاص أو الافتراضي", async () => {
    const page = await loadInventoryPage({ page: 1, variant: null });
    const ids = page.restock.rows.map((r) => r.variantId);
    expect(ids).toContain(lowVariantId);
    expect(ids).toContain(thresholdVariantId);
    expect(ids).not.toContain(variantId);
    expect(page.restock.rows.find((r) => r.variantId === thresholdVariantId)).toMatchObject({
      available: defaultThreshold + 2,
      threshold: defaultThreshold + 5,
    });
    expect(page.summary.low).toBeGreaterThanOrEqual(2);
    expect(page.summary.reserved).toBeGreaterThanOrEqual(5);
    expect(await countLowStock()).toBe(page.summary.low);
  });

  it("سجل الحركات بفلتر الحجم: الأحدث أولاً مع اسم الأدمن، وحركة النظام بدون اسم", async () => {
    await adjustStockAction(input({ type: "store_sale", quantity: "-1", note: "بيع بالمحل" }));
    const page = await loadInventoryPage({ page: 1, variant: variantId });
    expect(page.moves.variant?.id).toBe(variantId);
    expect(page.moves.rows.every((r) => r.variantId === variantId)).toBe(true);
    expect(page.moves.rows[0]).toMatchObject({
      type: "store_sale",
      onHandDelta: -1,
      note: "بيع بالمحل",
      actorId: admin,
      actorName: "Test Admin",
    });
    const reserved = page.moves.rows.find((r) => r.type === "order_reserved");
    expect(reserved).toMatchObject({ reservedDelta: 5, actorId: null, actorName: null });
  });
});

describe("الدفعات قريبة الانتهاء", () => {
  const batchIds: number[] = [];

  afterAll(async () => {
    if (batchIds.length) await db.delete(stockBatches).where(inArray(stockBatches.id, batchIds));
  });

  it("خلال المهلة بتظهر، البعيدة لا، و«خلصت» بيخفيها", async () => {
    const settings = await getSettings();
    const day = (offset: number) =>
      new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
    const rows = await db
      .insert(stockBatches)
      .values([
        { variantId, quantity: 3, lotNumber: "LOT-SOON", expiryDate: day(10), createdBy: admin },
        {
          variantId,
          quantity: 8,
          lotNumber: "LOT-FAR",
          expiryDate: day(settings.inventory.expiryWarningDays + 30),
          createdBy: admin,
        },
      ])
      .returning({ id: stockBatches.id });
    batchIds.push(...rows.map((r) => r.id));
    const [soon, far] = batchIds;

    const page = await loadInventoryPage({ page: 1, variant: null });
    const shown = page.batches.rows.map((b) => b.id);
    expect(shown).toContain(soon);
    expect(shown).not.toContain(far);
    const row = page.batches.rows.find((b) => b.id === soon)!;
    expect(row.daysLeft).toBeGreaterThanOrEqual(9);
    expect(row.daysLeft).toBeLessThanOrEqual(11);

    await loginAs(customer);
    expect(await setBatchDepletedAction({ batchId: soon, depleted: true })).toMatchObject({
      ok: false,
      code: "FORBIDDEN",
    });

    await loginAs(admin);
    expect(await setBatchDepletedAction({ batchId: soon, depleted: true })).toEqual({
      ok: true,
      data: undefined,
    });
    const after = await loadInventoryPage({ page: 1, variant: null });
    expect(after.batches.rows.map((b) => b.id)).not.toContain(soon);
    expect(await setBatchDepletedAction({ batchId: 2_000_000_000, depleted: true })).toMatchObject({
      ok: false,
      code: "BATCH_NOT_FOUND",
    });
  });
});
