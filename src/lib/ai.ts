import "server-only";
import { serverEnv } from "@/config/env";

/**
 * Wrapper لأي API متوافق مع OpenAI Chat Completions (Gemini، OpenAI، OpenRouter…) — fetch مباشر
 * بدون SDK (متل Resend وتيليجرام). ما بيعرف شي عن المتجر: الـ prompts والتنظيف بالـ features.
 *
 * - الإعداد: `AI_API_KEY` + `AI_BASE_URL` + `AI_MODEL` (التلاتة سوا)، وإلا `isAiConfigured()` = false.
 * - السجلات: سطر واحد لكل طلب (المهمة، النموذج، المدة، التوكنز) — **بدون** نص الطلب أو الرد.
 * - الأخطاء: `AiRequestError` بسبب عام؛ التفاصيل (status، جسم الخطأ) بالسجل بس، ما بتوصل للمتصفح.
 */

export type AiMessage = { role: "system" | "user" | "assistant"; content: string };

export type AiFailure =
  | "not_configured"
  | "timeout"
  | "rate_limited"
  | "failed"
  | "empty"
  /** الرد وقف عند `max_tokens` (`finish_reason: "length"`) — نص ناقص ما بينفع للحقل */
  | "truncated";

export class AiRequestError extends Error {
  constructor(readonly reason: AiFailure) {
    super(`AI request failed: ${reason}`);
    this.name = "AiRequestError";
  }
}

/** نماذج التفكير (Gemini 3) ممكن تاخد 20–30 ثانية حتى بنص قصير — هامش قبل حد الـ function */
const DEFAULT_TIMEOUT_MS = 60_000;

export function isAiConfigured(): boolean {
  return Boolean(serverEnv.AI_API_KEY && serverEnv.AI_BASE_URL && serverEnv.AI_MODEL);
}

type ChatCompletionResponse = {
  choices?: { message?: { content?: string | null }; finish_reason?: string | null }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number };
};

/**
 * طلب واحد ← نص الرد. `task` اسم قصير للسجلات (`product.description`).
 * `maxTokens` سقف الرد **مع التفكير** (نماذج الـ reasoning بتحسبه منه) — خلّي هامش واسع، الفوترة
 * على المستعمل بس. رد وقف عند السقف ← `truncated` (ما منرجّع نص ناقص).
 */
export async function completeChat({
  task,
  messages,
  maxTokens,
  temperature = 0.4,
  timeoutMs = DEFAULT_TIMEOUT_MS,
}: {
  task: string;
  messages: AiMessage[];
  maxTokens: number;
  temperature?: number;
  timeoutMs?: number;
}): Promise<string> {
  const apiKey = serverEnv.AI_API_KEY;
  const baseUrl = serverEnv.AI_BASE_URL;
  const model = serverEnv.AI_MODEL;
  if (!apiKey || !baseUrl || !model) throw new AiRequestError("not_configured");
  const reasoningEffort = serverEnv.AI_REASONING_EFFORT;

  const started = Date.now();
  const log = (fields: Record<string, unknown>) =>
    console.info(
      JSON.stringify({ event: "ai.request", task, model, ms: Date.now() - started, ...fields }),
    );

  let res: Response;
  try {
    res = await fetch(`${baseUrl.replace(/\/+$/, "")}/chat/completions`, {
      method: "POST",
      headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
      body: JSON.stringify({
        model,
        messages,
        max_tokens: maxTokens,
        temperature,
        ...(reasoningEffort && { reasoning_effort: reasoningEffort }),
      }),
      signal: AbortSignal.timeout(timeoutMs),
      cache: "no-store",
    });
  } catch (e) {
    const timedOut = e instanceof DOMException && e.name === "TimeoutError";
    log({ ok: false, error: timedOut ? "timeout" : "network" });
    throw new AiRequestError(timedOut ? "timeout" : "failed");
  }

  if (!res.ok) {
    // جسم الخطأ للسجل بس (مقصوص) — ممكن يحوي تفاصيل الحساب
    const detail = (await res.text().catch(() => "")).slice(0, 300);
    log({ ok: false, status: res.status, detail });
    throw new AiRequestError(res.status === 429 ? "rate_limited" : "failed");
  }

  const data = (await res.json().catch(() => null)) as ChatCompletionResponse | null;
  const choice = data?.choices?.[0];
  const text = choice?.message?.content?.trim() ?? "";
  const truncated = choice?.finish_reason === "length";
  log({
    ok: Boolean(text) && !truncated,
    finish: choice?.finish_reason ?? null,
    inputTokens: data?.usage?.prompt_tokens ?? null,
    outputTokens: data?.usage?.completion_tokens ?? null,
  });
  if (truncated) throw new AiRequestError("truncated");
  if (!text) throw new AiRequestError("empty");
  return text;
}
