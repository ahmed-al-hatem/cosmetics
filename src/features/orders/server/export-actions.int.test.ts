import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { createOrder } from "@/features/orders/server/create-order";
import { readFirstSheet } from "@/lib/spreadsheet";
import {
  checkoutInput,
  cleanup,
  createCatalog,
  createTestUser,
  ctx,
  type Catalog,
} from "@/test/fixtures";

/** تصدير الطلبات: الجلسة وهمية، والطلب والملف حقيقيين (Neon branch الـ test + exceljs) */
const session = vi.hoisted(() => ({ current: null as unknown }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/i18n/navigation", () => ({ getPathname: vi.fn(), redirect: vi.fn() }));
vi.mock("next-intl/server", () => ({
  getLocale: vi.fn(),
  getTranslations: async (ns: string) => (key: string) => `${ns}.${key}`,
}));
vi.mock("@/lib/auth", () => ({
  auth: { api: { getSession: async () => session.current } },
}));

const { exportOrdersAction } = await import("./export-actions");

let catalog: Catalog;
let admin: string;
let customer: string;
let orderNumber: number;

async function loginAs(userId: string | null) {
  if (!userId) {
    session.current = null;
    return;
  }
  const [user] = await db.select().from(users).where(eq(users.id, userId));
  session.current = { user, session: { id: "s", userId } };
}

beforeAll(async () => {
  [admin, customer] = await Promise.all([createTestUser(), createTestUser("customer")]);
  catalog = await createCatalog([{ stock: 10, priceUsdCents: 1000 }]);
  const order = await createOrder(
    await checkoutInput({ items: [{ variantId: catalog.variantIds[0], quantity: 2 }] }),
    ctx,
  );
  orderNumber = order.orderNumber;
});

afterAll(() => cleanup([catalog], [admin, customer]));

describe("exportOrdersAction", () => {
  it.each([
    ["بدون جلسة", () => null, "UNAUTHORIZED"],
    ["زبون", () => customer, "FORBIDDEN"],
  ])("%s ← مرفوض", async (_label, who, code) => {
    await loginAs(who());
    expect(await exportOrdersAction({})).toMatchObject({ ok: false, code });
  });

  it("بيصدّر الطلبات حسب فلاتر الرابط، صف لكل طلب مع بنوده", async () => {
    await loginAs(admin);
    const result = await exportOrdersAction({ q: String(orderNumber), tab: "awaiting" });
    if (!result.ok) throw new Error(result.code);
    expect(result.data.count).toBe(1);

    const sheet = await readFirstSheet(Buffer.from(result.data.file, "base64"), 10);
    const [header, row] = sheet!.rows;
    expect(header[0]).toBe("admin.orders.export.columns.number");
    const col = (key: string) => header.indexOf(`admin.orders.export.columns.${key}`);
    expect(row[col("number")]).toBe(orderNumber);
    expect(row[col("status")]).toBe("admin.status.awaiting");
    expect(row[col("quantity")]).toBe(2);
    expect(String(row[col("items")])).toContain("× 2");

    const none = await exportOrdersAction({ q: String(orderNumber), tab: "delivered" });
    expect(none).toMatchObject({ ok: true, data: { count: 0 } });
  });
});
