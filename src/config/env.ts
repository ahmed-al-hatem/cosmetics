import { z } from "zod";
import { REASONING_EFFORTS } from "./ai";

/**
 * المصدر الوحيد لمتغيرات البيئة. ممنوع `process.env` برا هالملف (ESLint)،
 * إلا db/load-env.ts و db/scripts/target-test.ts (اختيار الـ DB قبل أي import لـ @/db).
 *
 * - التحقق lazy لكل متغير لحاله، وبيتخزّن بعد أول قراءة: سكربت الـ seed أو اختبار
 *   ما بيحتاج R2 ما بيفشل لأن R2 مش مضبوط.
 * - instrumentation.ts بيستدعي assertServerEnv() و assertClientEnv() وقت الإقلاع،
 *   فالتطبيق بيفشل فوراً برسالة فيها كل المتغيرات الغلط (Vercel و VPS).
 * - رسائل الخطأ فيها اسم المتغير والسبب، **بدون القيمة**.
 */

type Source = Record<string, string | undefined>;
type Shape = Record<string, z.ZodType>;
type EnvOf<S extends Shape> = { readonly [K in keyof S]: z.output<S[K]> };

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1"]);

/** https فقط، و http مسموح بس لـ localhost/127.0.0.1. بيشيل الـ / بالآخر */
export const siteUrl = z
  .string()
  .superRefine((value, ctx) => {
    let url: URL;
    try {
      url = new URL(value);
    } catch {
      ctx.addIssue({ code: "custom", message: "not a valid URL" });
      return;
    }
    if (url.protocol === "https:") return;
    if (url.protocol === "http:" && LOCAL_HOSTS.has(url.hostname)) return;
    ctx.addIssue({ code: "custom", message: "must use https:// (http:// only for localhost)" });
  })
  .transform((value) => value.replace(/\/+$/, ""));

/** الـ Account ID لحاله (مش رابط الـ S3 API) */
export const r2AccountId = z
  .string()
  .regex(/^[0-9a-f]{32}$/, "expected the 32-char hex account ID, not a URL");

/** قائمة روابط مفصولة بفواصل (كل وحدة siteUrl). غايب ← [] */
export const originList = z
  .string()
  .optional()
  .transform((value) =>
    (value ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  )
  .pipe(z.array(siteUrl));

/** "true" / "false" بس. غايب ← false */
export const booleanFlag = z
  .enum(["true", "false"], { message: 'expected "true" or "false"' })
  .optional()
  .transform((value) => value === "true");

/** مرسل الإيميل: `name@domain` أو `Name <name@domain>` */
export const emailSender = z
  .string()
  .regex(/^(?:[^<>@]+<[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+>|[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+)$/, {
    message: 'expected "name@domain" or "Name <name@domain>"',
  });

const required = z.string().min(1);

export class EnvError extends Error {
  override name = "EnvError";
}

function describe(key: string, error: z.ZodError, missing: boolean): string {
  if (missing) return `Missing environment variable ${key}`;
  // issue.message بس — ما منستعمل input أو z.prettifyError حتى ما تطلع القيمة
  return `Invalid environment variable ${key}: ${error.issues.map((i) => i.message).join("; ")}`;
}

export function createEnv<S extends Shape>(
  shape: S,
  source: () => Source,
  { serverOnly = false }: { serverOnly?: boolean } = {},
) {
  const cache = new Map<keyof S, unknown>();

  function parse(key: keyof S & string) {
    const raw = source()[key];
    const value = raw === undefined || raw.trim() === "" ? undefined : raw;
    const result = shape[key].safeParse(value);
    return result.success
      ? { ok: true as const, data: result.data }
      : { ok: false as const, message: describe(key, result.error, value === undefined) };
  }

  const env = {} as EnvOf<S>;
  for (const key of Object.keys(shape) as (keyof S & string)[]) {
    Object.defineProperty(env, key, {
      enumerable: true,
      get() {
        if (serverOnly && typeof window !== "undefined") {
          throw new EnvError(`serverEnv.${key} was read in the browser`);
        }
        if (cache.has(key)) return cache.get(key);
        const result = parse(key);
        if (!result.ok) throw new EnvError(result.message);
        cache.set(key, result.data);
        return result.data;
      },
    });
  }

  /** بيتحقق من كل المتغيرات، وبيرمي خطأ واحد فيه كلها */
  function assertAll() {
    const errors = (Object.keys(shape) as (keyof S & string)[])
      .map(parse)
      .flatMap((r) => (r.ok ? [] : [r.message]));
    if (errors.length) throw new EnvError(`\n  ${errors.join("\n  ")}`);
  }

  /**
   * للـ config وقت الـ build (next.config.ts) حيث المتغير ممكن يكون غايب (الـ CI):
   * غايب ← undefined، موجود وغلط ← EnvError متل العادة.
   */
  function optional<K extends keyof S & string>(key: K): EnvOf<S>[K] | undefined {
    const raw = source()[key];
    return raw === undefined || raw.trim() === "" ? undefined : env[key];
  }

  return { env, assertAll, optional };
}

const server = createEnv(
  {
    DATABASE_URL: required,
    BETTER_AUTH_SECRET: z.string().min(32),
    BETTER_AUTH_URL: siteUrl,
    // اختياري: دومينات تانية غير BETTER_AUTH_URL (مثلاً www) — هاد موثوق تلقائياً
    BETTER_AUTH_TRUSTED_ORIGINS: originList,
    // اختياري: true ← Content-Security-Policy بدل Report-Only (config/csp.ts). بيحتاج redeploy
    CSP_ENFORCE: booleanFlag,
    TURNSTILE_SECRET_KEY: required,
    R2_ACCOUNT_ID: r2AccountId,
    R2_ACCESS_KEY_ID: required,
    R2_SECRET_ACCESS_KEY: required,
    R2_PUBLIC_BUCKET: required,
    R2_PRIVATE_BUCKET: required,
    R2_PUBLIC_URL: siteUrl,
    // اختياري: بدون token ما في إشعارات تيليجرام (متل chatId الفاضي بالإعدادات)
    TELEGRAM_BOT_TOKEN: z.string().optional(),
    // اختياري: إيميل استرجاع كلمة السر عبر Resend (lib/email.ts) — الاتنين سوا، وإلا ما في إرسال
    RESEND_API_KEY: z.string().startsWith("re_", 'expected a Resend API key ("re_…")').optional(),
    // المرسل من دومين موثّق بـ Resend: "SAM Kozmetik <no-reply@example.com>" أو العنوان لحاله
    EMAIL_FROM: emailSender.optional(),
    CRON_SECRET: z.string().min(16),
    // اختياري: مساعد الكتابة باللوحة (lib/ai.ts) — أي مزوّد متوافق مع OpenAI Chat Completions
    // (Gemini: https://generativelanguage.googleapis.com/v1beta/openai). التلاتة سوا، وإلا المساعد مخفي
    AI_API_KEY: z.string().min(1).optional(),
    AI_BASE_URL: siteUrl.optional(),
    AI_MODEL: z.string().min(1).optional(),
    // اختياري: عمق التفكير لنماذج الـ reasoning (Gemini 2.5/3): التفكير بياكل من max_tokens وبيبطّئ
    // الرد. low للنصوص القصيرة. فاضي ← ما بينبعت (لمزوّد ما بيدعمه)
    AI_REASONING_EFFORT: z.enum(REASONING_EFFORTS).optional(),
    // اختياري: نموذج المحاولة التانية لما الأساسي يعلق أو يرجّع ضغط (503 «high demand»). فاضي = نفسه
    AI_FALLBACK_MODEL: z.string().min(1).optional(),
  },
  () => process.env,
  { serverOnly: true },
);

export const serverEnv = server.env;
export const assertServerEnv = server.assertAll;
/** بس لـ next.config.ts — الكود العادي بيقرأ serverEnv.X (إجباري، والإقلاع بيتحقق منه) */
export const optionalServerEnv = server.optional;

// كل متغير مكتوب حرفياً حتى Next يحطّ قيمته بالـ bundle تبع الكلاينت
const client = createEnv(
  {
    NEXT_PUBLIC_SITE_URL: siteUrl,
    NEXT_PUBLIC_TURNSTILE_SITE_KEY: required,
  },
  () => ({
    NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
    NEXT_PUBLIC_TURNSTILE_SITE_KEY: process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY,
  }),
);

export const clientEnv = client.env;
export const assertClientEnv = client.assertAll;

/** سكربتات الـ DB بس (pnpm db:seed) */
export const scriptEnv = createEnv(
  {
    ADMIN_EMAIL: z.string().trim().toLowerCase().pipe(z.email()),
    ADMIN_PASSWORD: z.string().min(8),
  },
  () => process.env,
  { serverOnly: true },
).env;
