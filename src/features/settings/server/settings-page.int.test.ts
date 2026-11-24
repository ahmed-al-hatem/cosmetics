import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { bankAccounts, exchangeRates, settings, users } from "@/db/schema";
import { cleanup, createTestUser } from "@/test/fixtures";
import type { SettingsFormInput } from "@/features/settings/schemas";

/**
 * لوحة الإعدادات (8.5): الجلسة وهمية، والكتابة حقيقية على Neon branch الـ test.
 * كل صفوف الإعدادات بترجع متل ما كانت، وأسعار الصرف اللي انضافت بتنحذف.
 */
const session = vi.hoisted(() => ({ current: null as unknown }));
const requestPasswordReset = vi.hoisted(() => vi.fn(async () => ({ status: true })));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/cache", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/cache")>()),
  updateTag: vi.fn(),
  revalidatePath: vi.fn(),
}));
vi.mock("@/i18n/navigation", () => ({
  getPathname: vi.fn(() => "/reset-password"),
  redirect: vi.fn(),
}));
vi.mock("next-intl/server", () => ({ getLocale: vi.fn(async () => "ar") }));
vi.mock("@/lib/auth", () => ({
  auth: { api: { getSession: async () => session.current, requestPasswordReset } },
}));
vi.mock("@/lib/email", () => ({ isEmailConfigured: () => true }));

const { updateTag, revalidatePath } = await import("next/cache");
const {
  saveSettingsAction,
  saveBankAccountAction,
  deleteBankAccountAction,
  sendAdminPasswordResetAction,
  addAdminAction,
} = await import("./actions");
const { getSettings, getCurrentRate } = await import("./settings");

let admin: string;
let otherAdmin: string;
let bannedAdmin: string;
let customer: string;
let snapshot: (typeof settings.$inferSelect)[];
const bankIds: number[] = [];

async function loginAs(userId: string | null) {
  if (!userId) {
    session.current = null;
    return;
  }
  const [user] = await db.select().from(users).where(eq(users.id, userId));
  session.current = { user, session: { id: "s", userId } };
}

async function formInput(rate: string): Promise<SettingsFormInput> {
  return {
    profile: {
      name: { ar: "متجر الاختبار" },
      phone: "",
      whatsapp: "0532 000 00 09",
      email: "",
      address: { ar: "" },
      workingHours: { ar: "" },
      social: {},
      footerText: { ar: "" },
    },
    rate,
    shipping: { mode: "flat", flatRate: "4", freeThreshold: "30" },
    payments: {
      bank_transfer: true,
      whatsapp: true,
      cod: false,
      bankHours: "24",
      whatsappHours: "",
    },
    telegram: { chatId: "", newOrder: true, receipt: false, lowStock: false, dueSoon: true },
    banner: {
      enabled: false,
      title: { ar: "" },
      cta: { ar: "" },
      target: { kind: "all" },
    },
  };
}

beforeAll(async () => {
  [admin, otherAdmin, bannedAdmin, customer] = await Promise.all([
    createTestUser(),
    createTestUser(),
    createTestUser("admin", { banned: true }),
    createTestUser("customer"),
  ]);
  snapshot = await db.select().from(settings);
});

afterAll(async () => {
  // رجّع الإعدادات متل ما كانت (والمفاتيح الجديدة بتنحذف) قبل حذف المستخدمين (FK)
  await db.delete(settings);
  if (snapshot.length) await db.insert(settings).values(snapshot);
  await db.delete(exchangeRates).where(inArray(exchangeRates.createdBy, [admin]));
  if (bankIds.length) await db.delete(bankAccounts).where(inArray(bankAccounts.id, bankIds));
  await cleanup([], [admin, otherAdmin, bannedAdmin, customer]);
});

beforeEach(() => {
  vi.mocked(updateTag).mockClear();
  vi.mocked(revalidatePath).mockClear();
  requestPasswordReset.mockClear();
});

describe("saveSettingsAction", () => {
  it.each([
    ["بدون جلسة", () => null, "UNAUTHORIZED"],
    ["زبون", () => customer, "FORBIDDEN"],
    ["أدمن محظور", () => bannedAdmin, "FORBIDDEN"],
  ])("%s ← مرفوض وما في كتابة", async (_, who, code) => {
    await loginAs(who());
    const before = await db.select().from(settings);

    const res = await saveSettingsAction(await formInput("99"));

    expect(res).toEqual({ ok: false, code });
    expect(await db.select().from(settings)).toEqual(before);
    expect(updateTag).not.toHaveBeenCalled();
  });

  it("الأدمن ← كل المفاتيح بـ updatedBy، سعر جديد = صف جديد، وكل الصفحات بتتجدّد", async () => {
    await loginAs(admin);
    // مفتاح store_whatsapp القديم لازم ينحذف بالحفظ (اندمج بـ store_profile.whatsapp)
    await db
      .insert(settings)
      .values({ key: "store_whatsapp", value: "+905320000000" })
      .onConflictDoNothing();
    const rate = (Number(await getCurrentRate()) + 1.5).toFixed(4);

    const res = await saveSettingsAction(await formInput(rate));

    expect(res).toEqual({ ok: true, data: { rateChanged: true } });
    expect(await getCurrentRate()).toBe(rate);
    const [last] = await db
      .select()
      .from(exchangeRates)
      .orderBy(desc(exchangeRates.createdAt), desc(exchangeRates.id))
      .limit(1);
    expect(last?.createdBy).toBe(admin);

    const s = await getSettings();
    expect(s.store_profile.whatsapp).toBe("+905320000009");
    expect(s.shipping).toMatchObject({
      mode: "flat",
      flatRateUsdCents: 400,
      freeShippingThresholdUsdCents: 3000,
    });
    expect(s.reservation_windows).toEqual({ bank_transfer: 24, whatsapp: null });
    expect(s.telegram).toEqual({
      chatId: "",
      events: { newOrder: true, receipt: false, lowStock: false, dueSoon: true },
    });

    const rows = await db.select().from(settings);
    expect(rows.find((r) => r.key === "store_whatsapp")).toBeUndefined();
    for (const key of ["store_profile", "shipping", "payment_methods", "home_banner"]) {
      expect(rows.find((r) => r.key === key)?.updatedBy).toBe(admin);
    }
    expect(updateTag).toHaveBeenCalledWith("settings");
    expect(updateTag).toHaveBeenCalledWith("exchange-rate");
    expect(revalidatePath).toHaveBeenCalledWith("/", "layout");
  });

  it("نفس السعر ← ما في صف جديد", async () => {
    await loginAs(admin);
    const current = await getCurrentRate();
    const count = async () =>
      (await db.select({ id: exchangeRates.id }).from(exchangeRates)).length;
    const before = await count();

    const res = await saveSettingsAction(await formInput(String(Number(current))));

    expect(res).toEqual({ ok: true, data: { rateChanged: false } });
    expect(await count()).toBe(before);
    expect(updateTag).not.toHaveBeenCalledWith("exchange-rate");
  });

  it("تعطيل طريقة دفع بيوصل للإعدادات (الـ checkout بيخفيها)", async () => {
    await loginAs(admin);
    const input = await formInput(String(Number(await getCurrentRate())));
    input.payments.whatsapp = false;

    expect((await saveSettingsAction(input)).ok).toBe(true);
    expect((await getSettings()).payment_methods.whatsapp).toBe(false);
  });

  it("input غلط ← INVALID_INPUT مع الحقول", async () => {
    await loginAs(admin);
    const res = await saveSettingsAction(await formInput("0"));
    expect(res).toMatchObject({
      ok: false,
      code: "INVALID_INPUT",
      fieldErrors: { rate: "invalid_rate" },
    });
  });
});

describe("الحسابات البنكية", () => {
  const account = {
    bankName: "Ziraat",
    accountHolder: "SAM Test",
    iban: "TR33 0006 1005 1978 6457 8413 26",
    accountNumber: "",
    currency: "TRY",
    instructions: "",
    isActive: true,
  };

  it("زبون ← مرفوض", async () => {
    await loginAs(customer);
    expect(await saveBankAccountAction(account)).toEqual({ ok: false, code: "FORBIDDEN" });
  });

  it("إضافة، تعديل، حذف", async () => {
    await loginAs(admin);
    const created = await saveBankAccountAction(account);
    if (!created.ok) throw new Error(created.code);
    bankIds.push(created.data.id);

    const [row] = await db.select().from(bankAccounts).where(eq(bankAccounts.id, created.data.id));
    expect(row).toMatchObject({ iban: "TR330006100519786457841326", accountNumber: null });

    expect(
      (await saveBankAccountAction({ ...account, id: created.data.id, isActive: false })).ok,
    ).toBe(true);
    const [updated] = await db
      .select()
      .from(bankAccounts)
      .where(eq(bankAccounts.id, created.data.id));
    expect(updated?.isActive).toBe(false);

    expect(await deleteBankAccountAction({ id: created.data.id })).toEqual({
      ok: true,
      data: undefined,
    });
    expect(await deleteBankAccountAction({ id: created.data.id })).toEqual({
      ok: false,
      code: "BANK_ACCOUNT_NOT_FOUND",
    });
  });
});

describe("sendAdminPasswordResetAction", () => {
  it("للأدمن التاني ← رابط على إيميله", async () => {
    await loginAs(admin);
    expect(await sendAdminPasswordResetAction({ userId: otherAdmin })).toEqual({
      ok: true,
      data: undefined,
    });
    expect(requestPasswordReset).toHaveBeenCalledWith({
      body: { email: `${otherAdmin}@test.local`, redirectTo: "/reset-password" },
    });
  });

  it.each([
    ["لحالك", () => admin, "ADMIN_SELF"],
    ["لزبون", () => customer, "ADMIN_NOT_FOUND"],
    ["لأدمن محظور", () => bannedAdmin, "ADMIN_NOT_FOUND"],
  ])("%s ← مرفوض", async (_, target, code) => {
    await loginAs(admin);
    expect(await sendAdminPasswordResetAction({ userId: target() })).toEqual({ ok: false, code });
    expect(requestPasswordReset).not.toHaveBeenCalled();
  });

  it("زبون بيطلب ← FORBIDDEN", async () => {
    await loginAs(customer);
    expect(await sendAdminPasswordResetAction({ userId: otherAdmin })).toEqual({
      ok: false,
      code: "FORBIDDEN",
    });
  });
});

describe("addAdminAction", () => {
  const roleOf = async (id: string) =>
    (
      await db
        .select({ role: users.role, banned: users.banned })
        .from(users)
        .where(eq(users.id, id))
    )[0];

  it.each([
    ["بدون جلسة", () => null, "UNAUTHORIZED"],
    ["زبون", () => customer, "FORBIDDEN"],
    ["أدمن محظور", () => bannedAdmin, "FORBIDDEN"],
  ])("%s ← مرفوض وما في كتابة", async (_, who, code) => {
    const target = await createTestUser("customer");
    try {
      await loginAs(who());
      expect(await addAdminAction({ email: `${target}@test.local` })).toEqual({ ok: false, code });
      expect(await roleOf(target)).toEqual({ role: "customer", banned: false });
    } finally {
      await cleanup([], [target]);
    }
  });

  it("زبون ← أدمن (الإيميل بأي حالة أحرف)", async () => {
    const target = await createTestUser("customer");
    try {
      await loginAs(admin);
      expect(await addAdminAction({ email: `  ${target.toUpperCase()}@TEST.LOCAL ` })).toEqual({
        ok: true,
        data: { name: "Test Customer" },
      });
      expect(await roleOf(target)).toEqual({ role: "admin", banned: false });
    } finally {
      await cleanup([], [target]);
    }
  });

  it("أدمن موقوف ← بيرجع فعّال", async () => {
    const target = await createTestUser("admin", { banned: true });
    try {
      await loginAs(admin);
      expect((await addAdminAction({ email: `${target}@test.local` })).ok).toBe(true);
      expect(await roleOf(target)).toEqual({ role: "admin", banned: false });
    } finally {
      await cleanup([], [target]);
    }
  });

  it.each([
    ["أدمن فعّال", () => `${otherAdmin}@test.local`, "ADMIN_ALREADY"],
    ["إيميل مش مسجّل", () => "nobody-here@test.local", "ADMIN_ACCOUNT_NOT_FOUND"],
  ])("%s ← %s", async (_, email, code) => {
    await loginAs(admin);
    expect(await addAdminAction({ email: email() })).toEqual({ ok: false, code });
  });

  it("إيميل غلط ← INVALID_INPUT", async () => {
    await loginAs(admin);
    const res = await addAdminAction({ email: "not-an-email" });
    expect(res).toMatchObject({ ok: false, code: "INVALID_INPUT" });
  });
});
