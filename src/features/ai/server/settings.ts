import "server-only";
import { eq, sql } from "drizzle-orm";
import { unstable_cache } from "next/cache";
import { db, type Executor } from "@/db";
import { settings, users } from "@/db/schema";
import { tags } from "@/config/cache-tags";
import { aiEnvConnection, AiRequestError, completeChat } from "@/lib/ai";
import { consumeRateLimit } from "@/lib/rate-limit";
import { openSecret, sealSecret } from "@/lib/secret-box";
import {
  AI_SETTINGS_KEY,
  AI_TEST_LIMIT,
  lastFour,
  resolveAi,
  withAiDefaults,
  type AiSettings,
  type AiSource,
  type ResolvedAi,
} from "../config";
import { AiSettingsError } from "../errors";
import type { AiSettingsInput } from "../schemas";

/** الصف كما هو (مع المفتاح المشفّر) — بس جوّا السيرفر */
async function readStored(executor: Executor = db): Promise<AiSettings> {
  const [row] = await executor
    .select({ value: settings.value })
    .from(settings)
    .where(eq(settings.key, AI_SETTINGS_KEY));
  return withAiDefaults(row?.value as Partial<AiSettings> | undefined);
}

/** مكاش بـ tag `ai-settings` — كل طلب للمساعد بيقرأه، وبيتلغى مع كل حفظ */
const readStoredCached = unstable_cache(() => readStored(), ["ai-settings"], {
  tags: [tags.aiSettings],
});

export type AiRuntime = ResolvedAi & {
  instructions: string;
  blockedTerms: string[];
  ratePer10Min: number;
};

/** كل اللي بيلزم المساعد بكل طلب: الاتصال (اللوحة ثم البيئة)، التشغيل، التعليمات، الحدود */
export async function getAiRuntime(): Promise<AiRuntime> {
  const stored = await readStoredCached();
  const panelKey = stored.apiKey ? openSecret(stored.apiKey.sealed) : null;
  return {
    ...resolveAi(stored, aiEnvConnection(), panelKey),
    instructions: stored.instructions,
    blockedTerms: stored.blockedTerms,
    ratePer10Min: stored.ratePer10Min,
  };
}

/** زر المساعد بفورم المنتج بيبيّن بس إذا الاتصال كامل والمساعد مفعّل */
export async function isAiReady(): Promise<boolean> {
  const runtime = await getAiRuntime();
  return runtime.enabled && runtime.connection !== null;
}

export type AiKeyStatus =
  | { source: "panel"; last4: string; setAt: string; setByName: string | null }
  /** محفوظ باللوحة بس ما بينفك (تغيّر `BETTER_AUTH_SECRET`) — لازم يتعيّن من جديد */
  | { source: "unreadable"; setAt: string }
  | { source: "env" | "none" };

/** للصفحة: الإعدادات بدون المفتاح، حالة المفتاح، وقيم البيئة (مش سرية) كـ placeholder */
export type AiSettingsPageData = {
  settings: Omit<AiSettings, "apiKey">;
  key: AiKeyStatus;
  env: {
    baseUrl: string | null;
    model: string | null;
    fallbackModel: string | null;
    reasoningEffort: string | null;
  };
  sources: Record<"baseUrl" | "model" | "fallbackModel" | "reasoningEffort", AiSource>;
  ready: boolean;
};

export async function loadAiSettingsPage(): Promise<AiSettingsPageData> {
  const stored = await readStored();
  const env = aiEnvConnection();
  const panelKey = stored.apiKey ? openSecret(stored.apiKey.sealed) : null;
  const resolved = resolveAi(stored, env, panelKey);

  let key: AiKeyStatus;
  if (stored.apiKey && panelKey) {
    const [by] = await db
      .select({ name: users.name })
      .from(users)
      .where(eq(users.id, stored.apiKey.setBy));
    key = {
      source: "panel",
      last4: stored.apiKey.last4,
      setAt: stored.apiKey.setAt,
      setByName: by?.name ?? null,
    };
  } else if (stored.apiKey) {
    key = { source: "unreadable", setAt: stored.apiKey.setAt };
  } else {
    key = { source: env.apiKey ? "env" : "none" };
  }

  const { apiKey: _key, ...rest } = stored;
  return {
    settings: rest,
    key,
    env: {
      baseUrl: env.baseUrl ?? null,
      model: env.model ?? null,
      fallbackModel: env.fallbackModel ?? null,
      reasoningEffort: env.reasoningEffort ?? null,
    },
    sources: {
      baseUrl: resolved.sources.baseUrl,
      model: resolved.sources.model,
      fallbackModel: resolved.sources.fallbackModel,
      reasoningEffort: resolved.sources.reasoningEffort,
    },
    ready: resolved.enabled && resolved.connection !== null,
  };
}

/** قراءة + تعديل + كتابة بـ transaction مع قفل الصف — حفظ الإعدادات والمفتاح بنفس اللحظة ما بيضيّعوا بعض */
async function updateStored(adminId: string, change: (current: AiSettings) => AiSettings) {
  await db.transaction(async (tx) => {
    const [row] = await tx
      .select({ value: settings.value })
      .from(settings)
      .where(eq(settings.key, AI_SETTINGS_KEY))
      .for("update");
    const next = change(withAiDefaults(row?.value as Partial<AiSettings> | undefined));
    await tx
      .insert(settings)
      .values({ key: AI_SETTINGS_KEY, value: next, updatedBy: adminId })
      .onConflictDoUpdate({
        target: settings.key,
        set: { value: next, updatedBy: adminId, updatedAt: sql`now()` },
      });
  });
}

export function saveAiSettings(input: AiSettingsInput, adminId: string) {
  return updateStored(adminId, (current) => ({ ...current, ...input }));
}

/** المفتاح بينحفظ مشفّر؛ ما بيرجع ولا بينطبع */
export function setAiKey(apiKey: string, adminId: string) {
  return updateStored(adminId, (current) => ({
    ...current,
    apiKey: {
      sealed: sealSecret(apiKey),
      last4: lastFour(apiKey),
      setAt: new Date().toISOString(),
      setBy: adminId,
    },
  }));
}

/** بعد الحذف المساعد بيرجع لـ `AI_API_KEY` من البيئة (إذا موجود) */
export async function clearAiKey(adminId: string) {
  const stored = await readStored();
  if (!stored.apiKey) throw new AiSettingsError("AI_KEY_NOT_SET");
  await updateStored(adminId, (current) => ({ ...current, apiKey: null }));
}

export type AiTestResult =
  | { ok: true; ms: number; model: string }
  | { ok: false; ms: number; reason: AiRequestError["reason"] };

/**
 * طلب حقيقي صغير بالإعدادات المحفوظة (محاولة وحدة على النموذج الأساسي — الاختبار بيقيس هو).
 * محدود لكل أدمن لأنه بيكلّف.
 */
export async function testAiConnection(adminId: string): Promise<AiTestResult> {
  if (!(await consumeRateLimit(`ai:test:${adminId}`, AI_TEST_LIMIT))) {
    throw new AiSettingsError("AI_TEST_LIMITED");
  }
  // مباشرة من الـ DB (مش الكاش) — الاختبار بعد الحفظ لازم يشوف آخر قيمة
  const stored = await readStored();
  const panelKey = stored.apiKey ? openSecret(stored.apiKey.sealed) : null;
  const { connection } = resolveAi(stored, aiEnvConnection(), panelKey);
  const started = Date.now();
  if (!connection) return { ok: false, ms: 0, reason: "not_configured" };

  try {
    await completeChat({
      connection: { ...connection, attempts: 1 },
      task: "settings.test",
      messages: [{ role: "user", content: "Reply with the single word OK." }],
      maxTokens: 1024,
      temperature: 0,
    });
    return { ok: true, ms: Date.now() - started, model: connection.model };
  } catch (e) {
    if (e instanceof AiRequestError)
      return { ok: false, ms: Date.now() - started, reason: e.reason };
    throw e;
  }
}
