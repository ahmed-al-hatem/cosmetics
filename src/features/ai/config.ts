import type { ReasoningEffort } from "@/config/ai";
import type { AiConnection } from "@/lib/ai";

/**
 * إعدادات المساعد الذكي (نقي — السيرفر والواجهة). بتنحفظ بـ `settings` تحت المفتاح `ai` (JSONB، بدون
 * migration). كل حقل اتصال فاضي باللوحة بياخد قيمته من متغيرات البيئة `AI_*` — فالإعداد القديم
 * على Vercel بيضل شغّال، واللوحة بتتجاوزه حقل حقل.
 */

export const AI_SETTINGS_KEY = "ai";

/** مزوّدين متوافقين مع OpenAI Chat Completions — اختيار المزوّد بيعبّي الرابط بس */
export const AI_PROVIDERS = [
  { id: "gemini", baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai" },
  { id: "openai", baseUrl: "https://api.openai.com/v1" },
  { id: "openrouter", baseUrl: "https://openrouter.ai/api/v1" },
] as const;

/**
 * اقتراحات بحقل النموذج (datalist) — الأدمن بيقدر يكتب غيرها. بدون 2.5: Google رجّعت 404 «no longer
 * available to new users» لـ gemini-2.5-flash-lite على حساب المتجر (2026-11-22).
 */
export const AI_MODEL_SUGGESTIONS = [
  "gemini-3.1-flash-lite",
  "gemini-3.5-flash-lite",
  "gemini-3.5-flash",
  "gemini-3.8-flash",
] as const;

export const AI_LIMITS = {
  instructionsMax: 1000,
  blockedTermsMax: 50,
  blockedTermMax: 40,
  modelMax: 100,
  apiKeyMin: 8,
  apiKeyMax: 500,
  ratePer10Min: { min: 5, max: 100 },
  timeoutSec: { min: 10, max: 60 },
} as const;

/** اختبار الاتصال من اللوحة — طلب حقيقي بيكلّف، فمحدود */
export const AI_TEST_LIMIT = { max: 10, windowMs: 10 * 60_000 } as const;

/** المفتاح محفوظ مشفّر (`lib/secret-box`) — ما بيطلع من السيرفر غير آخر 4 حروف */
export type StoredAiKey = { sealed: string; last4: string; setAt: string; setBy: string };

export type AiSettings = {
  enabled: boolean;
  /** null = من `AI_BASE_URL` */
  baseUrl: string | null;
  model: string | null;
  fallbackModel: string | null;
  /** null = من `AI_REASONING_EFFORT` (وإذا فاضي ما بينبعت) */
  reasoningEffort: ReasoningEffort | null;
  timeoutSec: number;
  retry: boolean;
  /** طلبات المساعد لكل أدمن بـ 10 دقايق */
  ratePer10Min: number;
  /** تعليمات المتجر (الأسلوب، كلمات مفضّلة) — بتنضاف تحت القواعد الثابتة، ما بتلغيها */
  instructions: string;
  /** كلمات ممنوعة زيادة على الكلمات العلاجية الثابتة — تنبيه بالفورم */
  blockedTerms: string[];
  apiKey: StoredAiKey | null;
};

export const AI_DEFAULTS: AiSettings = {
  enabled: true,
  baseUrl: null,
  model: null,
  fallbackModel: null,
  reasoningEffort: null,
  timeoutSec: 35,
  retry: true,
  ratePer10Min: 30,
  instructions: "",
  blockedTerms: [],
  apiKey: null,
};

/** صف قديم أو ناقص ← القيم الافتراضية للحقول الناقصة */
export function withAiDefaults(stored: Partial<AiSettings> | null | undefined): AiSettings {
  return { ...AI_DEFAULTS, ...(stored ?? {}) };
}

export type AiSource = "panel" | "env" | "none";

export type ResolvedAi = {
  enabled: boolean;
  /** null = ناقص مفتاح أو رابط أو نموذج */
  connection: AiConnection | null;
  sources: Record<"apiKey" | "baseUrl" | "model" | "fallbackModel" | "reasoningEffort", AiSource>;
};

/**
 * اللوحة أولاً، بعدين البيئة — حقل حقل. `panelKey` = المفتاح المفكوك من اللوحة (null إذا ما في، أو
 * ما انفك بعد تغيير `BETTER_AUTH_SECRET`).
 */
export function resolveAi(
  settings: AiSettings,
  env: Partial<AiConnection>,
  panelKey: string | null,
): ResolvedAi {
  const pick = <T>(panel: T | null, fromEnv: T | null | undefined) =>
    panel !== null
      ? { value: panel, source: "panel" as const }
      : fromEnv != null && fromEnv !== ""
        ? { value: fromEnv, source: "env" as const }
        : { value: null, source: "none" as const };

  const apiKey = pick(panelKey, env.apiKey);
  const baseUrl = pick(settings.baseUrl, env.baseUrl);
  const model = pick(settings.model, env.model);
  const fallbackModel = pick(settings.fallbackModel, env.fallbackModel);
  const reasoningEffort = pick(settings.reasoningEffort, env.reasoningEffort);

  const connection =
    apiKey.value && baseUrl.value && model.value
      ? {
          apiKey: apiKey.value,
          baseUrl: baseUrl.value,
          model: model.value,
          fallbackModel: fallbackModel.value,
          reasoningEffort: reasoningEffort.value,
          timeoutMs: settings.timeoutSec * 1000,
          attempts: settings.retry ? (2 as const) : (1 as const),
        }
      : null;

  return {
    enabled: settings.enabled,
    connection,
    sources: {
      apiKey: apiKey.source,
      baseUrl: baseUrl.source,
      model: model.source,
      fallbackModel: fallbackModel.source,
      reasoningEffort: reasoningEffort.source,
    },
  };
}

/** نص الكلمات الممنوعة من الفورم (فواصل أو أسطر) ← قائمة نظيفة بدون تكرار */
export function parseBlockedTerms(text: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of text.split(/[\n,،]/)) {
    const term = raw.trim().replace(/\s+/g, " ");
    if (term && !seen.has(term)) {
      seen.add(term);
      out.push(term);
    }
  }
  return out;
}

export function lastFour(key: string): string {
  return key.slice(-4);
}
