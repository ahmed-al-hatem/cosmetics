import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { settings, users, type StoreProfile } from "@/db/schema";
import { seedSettings } from "@/db/seed";
import { cleanup, createTestUser } from "@/test/fixtures";
import type { StoreProfileFormInput } from "@/features/settings/schemas";

/**
 * الجلسة وهمية (Better Auth بيقرأ الكوكي من headers())، بس المستخدم والكتابة حقيقيين
 * على Neon branch الـ test. الـ guard نفسه (isActiveAdmin، UNAUTHORIZED/FORBIDDEN) حقيقي.
 */
const session = vi.hoisted(() => ({ current: null as unknown }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/cache", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/cache")>()),
  updateTag: vi.fn(),
}));
// الـ guard بيستوردهم لـ requireAdminPage بس (مش مستخدمين بالـ action)، و next-intl ما بيتحمّل برا Next
vi.mock("@/i18n/navigation", () => ({ getPathname: vi.fn(), redirect: vi.fn() }));
vi.mock("next-intl/server", () => ({ getLocale: vi.fn() }));
vi.mock("@/lib/auth", () => ({
  auth: { api: { getSession: async () => session.current } },
}));

const { updateTag } = await import("next/cache");
const { updateStoreProfileAction } = await import("./actions");

const input: StoreProfileFormInput = {
  name: { ar: "متجر الاختبار" },
  phone: "0532 000 00 01",
  whatsapp: "0532 000 00 02",
  email: "store@test.local",
  address: { ar: "إسطنبول" },
  workingHours: { ar: "10–22" },
  social: { instagram: "https://instagram.com/test" },
  footerText: { ar: "فوتر" },
};

let admin: string;
let bannedAdmin: string;
let customer: string;
let original: typeof settings.$inferSelect | undefined;

async function loginAs(userId: string | null) {
  if (!userId) {
    session.current = null;
    return;
  }
  const [user] = await db.select().from(users).where(eq(users.id, userId));
  session.current = { user, session: { id: "s", userId } };
}

async function readRow() {
  const [row] = await db.select().from(settings).where(eq(settings.key, "store_profile"));
  return row;
}

beforeAll(async () => {
  [admin, bannedAdmin, customer] = await Promise.all([
    createTestUser(),
    createTestUser(),
    createTestUser("customer"),
  ]);
  await db.update(users).set({ banned: true }).where(eq(users.id, bannedAdmin));
  original = await readRow();
});

afterAll(async () => {
  // رجّع store_profile متل ما كان (أو احذفه إذا ما كان موجود) قبل حذف المستخدمين (FK updatedBy)
  if (original) {
    await db
      .update(settings)
      .set({ value: original.value, updatedBy: original.updatedBy, updatedAt: original.updatedAt })
      .where(eq(settings.key, "store_profile"));
  } else {
    await db.delete(settings).where(eq(settings.key, "store_profile"));
  }
  await cleanup([], [admin, bannedAdmin, customer]);
});

beforeEach(() => vi.mocked(updateTag).mockClear());

describe("updateStoreProfileAction", () => {
  it.each([
    ["بدون جلسة", () => null, "UNAUTHORIZED"],
    ["زبون", () => customer, "FORBIDDEN"],
    ["أدمن محظور", () => bannedAdmin, "FORBIDDEN"],
  ])("%s ← مرفوض وما في كتابة", async (_, who, code) => {
    const before = await readRow();
    await loginAs(who());

    const res = await updateStoreProfileAction(input);

    expect(res).toEqual({ ok: false, code });
    expect(await readRow()).toEqual(before);
    expect(updateTag).not.toHaveBeenCalled();
  });

  it("الأدمن ← بينكتب مطبّع مع updatedBy، والـ tag بيتلغى", async () => {
    await loginAs(admin);

    const res = await updateStoreProfileAction(input);

    expect(res).toEqual({ ok: true, data: undefined });
    const row = await readRow();
    expect(row?.updatedBy).toBe(admin);
    expect(row?.value).toMatchObject({
      name: { ar: "متجر الاختبار" },
      phone: "+905320000001",
      whatsapp: "+905320000002",
      social: { instagram: "https://instagram.com/test" },
    } satisfies Partial<StoreProfile>);
    expect(updateTag).toHaveBeenCalledWith("settings");
  });

  it("input غلط ← INVALID_INPUT بعد الصلاحية", async () => {
    await loginAs(admin);
    const res = await updateStoreProfileAction({ ...input, phone: "123" });
    expect(res).toMatchObject({
      ok: false,
      code: "INVALID_INPUT",
      fieldErrors: { phone: "invalid_phone" },
    });
  });
});

describe("seedSettings", () => {
  it("ما بيكتب فوق store_profile معدّل", async () => {
    await loginAs(admin);
    await updateStoreProfileAction(input);
    const before = await readRow();

    await seedSettings(db);

    expect(await readRow()).toEqual(before);
  });
});
