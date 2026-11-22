import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { settings, users } from "@/db/schema";
import { cleanup, createTestUser } from "@/test/fixtures";
import { AI_SETTINGS_KEY, type AiSettings } from "@/features/ai/config";
import type { AiSettingsFormInput } from "@/features/ai/schemas";

/**
 * إعدادات المساعد على Neon branch الـ test: الصلاحيات، الحفظ مع updatedBy، المفتاح مشفّر وما بيرجع،
 * والبيئة احتياط حقل حقل. الجلسة وهمية والـ guard حقيقي (متل store-profile.int.test.ts).
 * `unstable_cache` بيرجع الدالة نفسها (برا Next ما في كاش).
 */
const session = vi.hoisted(() => ({ current: null as unknown }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/cache", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/cache")>()),
  updateTag: vi.fn(),
  unstable_cache: (fn: unknown) => fn,
}));
vi.mock("@/i18n/navigation", () => ({ getPathname: vi.fn(), redirect: vi.fn() }));
vi.mock("next-intl/server", () => ({ getLocale: vi.fn() }));
vi.mock("@/lib/auth", () => ({
  auth: { api: { getSession: async () => session.current } },
}));

const { updateTag } = await import("next/cache");
const { saveAiSettingsAction, setAiKeyAction, clearAiKeyAction } = await import("./actions");
const { getAiRuntime, loadAiSettingsPage } = await import("./settings");

const form: AiSettingsFormInput = {
  enabled: true,
  baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai/",
  model: "gemini-3.1-flash-lite",
  fallbackModel: "",
  reasoningEffort: "low",
  timeoutSec: 20,
  retry: false,
  ratePer10Min: 12,
  instructions: "أسلوب ودود",
  blockedTerms: "مضمون، أرخص سعر",
};

let admin: string;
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
  const [row] = await db.select().from(settings).where(eq(settings.key, AI_SETTINGS_KEY));
  return row;
}

beforeAll(async () => {
  [admin, customer] = await Promise.all([createTestUser(), createTestUser("customer")]);
  original = await readRow();
  await db.delete(settings).where(eq(settings.key, AI_SETTINGS_KEY));
});

afterAll(async () => {
  await db.delete(settings).where(eq(settings.key, AI_SETTINGS_KEY));
  if (original) await db.insert(settings).values(original);
  await cleanup([], [admin, customer]);
});

beforeEach(() => {
  vi.mocked(updateTag).mockClear();
  vi.unstubAllEnvs();
});

describe("AI settings actions", () => {
  it("refuses a customer and writes nothing", async () => {
    await loginAs(customer);
    expect(await saveAiSettingsAction(form)).toMatchObject({ ok: false, code: "FORBIDDEN" });
    expect(await setAiKeyAction({ apiKey: "AIza-secret-12345" })).toMatchObject({
      ok: false,
      code: "FORBIDDEN",
    });
    await loginAs(null);
    expect(await clearAiKeyAction()).toMatchObject({ ok: false, code: "UNAUTHORIZED" });
    expect(await readRow()).toBeUndefined();
  });

  it("rejects an internal link (SSRF) and a bad model name", async () => {
    await loginAs(admin);
    const result = await saveAiSettingsAction({
      ...form,
      baseUrl: "https://127.0.0.1/v1",
      model: "gemini 3; drop",
    });
    expect(result).toMatchObject({ ok: false, code: "INVALID_INPUT" });
    if (!result.ok) expect(Object.keys(result.fieldErrors ?? {})).toEqual(["baseUrl", "model"]);
  });

  it("saves the settings with updatedBy and normalizes the fields", async () => {
    await loginAs(admin);
    expect(await saveAiSettingsAction(form)).toEqual({ ok: true, data: undefined });
    expect(updateTag).toHaveBeenCalledWith("ai-settings");

    const row = await readRow();
    expect(row?.updatedBy).toBe(admin);
    expect(row?.value).toMatchObject({
      baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
      model: "gemini-3.1-flash-lite",
      fallbackModel: null,
      blockedTerms: ["مضمون", "أرخص سعر"],
      apiKey: null,
    });
  });

  it("stores the key sealed, never returns it, and the runtime uses it over the env", async () => {
    vi.stubEnv("AI_API_KEY", "env-key-value");
    await loginAs(admin);
    expect(await setAiKeyAction({ apiKey: "  AIza-panel-secret-9876  " })).toEqual({
      ok: true,
      data: undefined,
    });

    const stored = (await readRow())?.value as AiSettings;
    expect(stored.apiKey?.last4).toBe("9876");
    expect(JSON.stringify(stored)).not.toContain("panel-secret");

    const page = await loadAiSettingsPage();
    expect(page.key).toMatchObject({ source: "panel", last4: "9876" });
    expect(JSON.stringify(page)).not.toContain("panel-secret");
    expect(JSON.stringify(page)).not.toContain("sealed");

    const runtime = await getAiRuntime();
    expect(runtime.connection).toMatchObject({
      apiKey: "AIza-panel-secret-9876",
      model: "gemini-3.1-flash-lite",
      timeoutMs: 20_000,
      attempts: 1,
    });
    expect(runtime).toMatchObject({ ratePer10Min: 12, instructions: "أسلوب ودود" });
  });

  it("saving settings later keeps the key; clearing it falls back to the env key", async () => {
    await loginAs(admin);
    await saveAiSettingsAction({ ...form, ratePer10Min: 40 });
    expect(((await readRow())?.value as AiSettings).apiKey?.last4).toBe("9876");

    vi.stubEnv("AI_API_KEY", "env-key-value");
    expect(await clearAiKeyAction()).toEqual({ ok: true, data: undefined });
    expect(await clearAiKeyAction()).toMatchObject({ ok: false, code: "AI_KEY_NOT_SET" });
    expect((await loadAiSettingsPage()).key.source).toBe("env");
  });
});
