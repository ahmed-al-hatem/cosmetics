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

/**
 * لكل محاولة. gemini-3.5-flash (مع `reasoning_effort: low`) رد بـ 1–23 ثانية، وأحياناً طلب بيعلق أو
 * Google بترجّع 503 «high demand» — فمحاولة تانية (على `AI_FALLBACK_MODEL` إذا موجود) أحسن من انتظار
 * طويل. الأسوأ ≈ 2 × 35 ث + الانتظار، تحت حد الـ function.
 */
const ATTEMPT_TIMEOUT_MS = 35_000;
const MAX_ATTEMPTS = 2;
const RETRY_DELAY_MS = 800;

export function isAiConfigured(): boolean {
  return Boolean(serverEnv.AI_API_KEY && serverEnv.AI_BASE_URL && serverEnv.AI_MODEL);
}

type ChatCompletionResponse = {
  choices?: { message?: { content?: string | null }; finish_reason?: string | null }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number };
};

/** فشل مؤقت بيستاهل محاولة تانية: انقطاع/مهلة/ضغط/خطأ من المزوّد. مش 4xx ولا رد مقطوع */
type AttemptFailure = { reason: AiFailure; retryable: boolean };

/**
 * طلب ← نص الرد. `task` اسم قصير للسجلات (`product.description`).
 * `maxTokens` سقف الرد **مع التفكير** (نماذج الـ reasoning بتحسبه منه) — خلّي هامش واسع، الفوترة
 * على المستعمل بس. رد وقف عند السقف ← `truncated` (ما منرجّع نص ناقص).
 * فشل مؤقت (مهلة `timeoutMs` لكل محاولة، شبكة، 429، 5xx، رد فاضي) ← محاولة تانية بعد انتظار قصير،
 * على `AI_FALLBACK_MODEL` إذا محدد (نموذج مضغوط ما بيفيده نفس الطلب مرة تانية).
 */
export async function completeChat({
  task,
  messages,
  maxTokens,
  temperature = 0.4,
  timeoutMs = ATTEMPT_TIMEOUT_MS,
  attempts = MAX_ATTEMPTS,
}: {
  task: string;
  messages: AiMessage[];
  maxTokens: number;
  temperature?: number;
  timeoutMs?: number;
  attempts?: number;
}): Promise<string> {
  const apiKey = serverEnv.AI_API_KEY;
  const baseUrl = serverEnv.AI_BASE_URL;
  const primaryModel = serverEnv.AI_MODEL;
  if (!apiKey || !baseUrl || !primaryModel) throw new AiRequestError("not_configured");
  const reasoningEffort = serverEnv.AI_REASONING_EFFORT;
  const fallbackModel = serverEnv.AI_FALLBACK_MODEL ?? primaryModel;
  const url = `${baseUrl.replace(/\/+$/, "")}/chat/completions`;

  async function attempt(n: number): Promise<string | AttemptFailure> {
    const model = n === 1 ? primaryModel : fallbackModel;
    const body = JSON.stringify({
      model,
      messages,
      max_tokens: maxTokens,
      temperature,
      ...(reasoningEffort && { reasoning_effort: reasoningEffort }),
    });
    const started = Date.now();
    const log = (fields: Record<string, unknown>) =>
      console.info(
        JSON.stringify({
          event: "ai.request",
          task,
          model,
          attempt: n,
          ms: Date.now() - started,
          ...fields,
        }),
      );

    let res: Response;
    try {
      res = await fetch(url, {
        method: "POST",
        headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
        body,
        signal: AbortSignal.timeout(timeoutMs),
        cache: "no-store",
      });
    } catch (e) {
      const timedOut = e instanceof DOMException && e.name === "TimeoutError";
      log({ ok: false, error: timedOut ? "timeout" : "network" });
      return { reason: timedOut ? "timeout" : "failed", retryable: true };
    }

    if (!res.ok) {
      // جسم الخطأ للسجل بس (مقصوص) — ممكن يحوي تفاصيل الحساب
      const detail = (await res.text().catch(() => "")).slice(0, 300);
      log({ ok: false, status: res.status, detail });
      // 429 حد الطلبات، 503 = النموذج مضغوط («high demand») ← «الخدمة مشغولة» للأدمن
      const busy = res.status === 429 || res.status === 503;
      return { reason: busy ? "rate_limited" : "failed", retryable: busy || res.status >= 500 };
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
    // مقطوع ← نفس السقف بيقطعه مرة تانية، فما في إعادة
    if (truncated) return { reason: "truncated", retryable: false };
    if (!text) return { reason: "empty", retryable: true };
    return text;
  }

  let failure: AttemptFailure = { reason: "failed", retryable: false };
  for (let n = 1; n <= attempts; n++) {
    if (n > 1) await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
    const result = await attempt(n);
    if (typeof result === "string") return result;
    failure = result;
    if (!result.retryable) break;
  }
  throw new AiRequestError(failure.reason);
}
