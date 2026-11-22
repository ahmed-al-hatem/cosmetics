import "@/i18n/zod";
import { z } from "zod";
import { REASONING_EFFORTS } from "@/config/ai";
import { AI_LIMITS, parseBlockedTerms } from "./config";

/** حقل فاضي بالفورم ← null (يعني «من متغيرات البيئة») */
const emptyToNull = <T extends z.ZodType>(schema: T) =>
  z.union([z.literal(""), schema]).transform((v) => (v === "" ? null : v) as z.output<T> | null);

/**
 * رابط المزوّد: https بس، بدون مستخدم/كلمة سر بالرابط، ومش عنوان محلي أو شبكة داخلية — السيرفر
 * بيبعت عليه المفتاح، فما منسمح يتوجّه لجوّا (SSRF) حتى لو الأدمن موثوق.
 */
const PRIVATE_HOST =
  /^(localhost|.*\.local|.*\.internal|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|0\.|\[?::1\]?$|\[?f[cd][0-9a-f]{2}:)/i;
export const aiBaseUrl = z
  .string()
  .trim()
  .max(300)
  .refine((value) => {
    try {
      const url = new URL(value);
      return (
        url.protocol === "https:" &&
        !url.username &&
        !url.password &&
        !PRIVATE_HOST.test(url.hostname)
      );
    } catch {
      return false;
    }
  }, "invalid_https_url")
  .transform((value) => value.replace(/\/+$/, ""));

/** اسم نموذج: حروف لاتينية وأرقام و . _ : / - (OpenRouter: `google/gemini-…`) */
const modelName = z
  .string()
  .trim()
  .max(AI_LIMITS.modelMax)
  .regex(/^[A-Za-z0-9][A-Za-z0-9._:/-]*$/, "invalid_ai_model");

export const aiSettingsSchema = z.object({
  enabled: z.boolean(),
  baseUrl: emptyToNull(aiBaseUrl),
  model: emptyToNull(modelName),
  fallbackModel: emptyToNull(modelName),
  /** "" = من البيئة */
  reasoningEffort: emptyToNull(z.enum(REASONING_EFFORTS)),
  timeoutSec: z
    .number("invalid_ai_number")
    .int("invalid_ai_number")
    .min(AI_LIMITS.timeoutSec.min, "invalid_ai_number")
    .max(AI_LIMITS.timeoutSec.max, "invalid_ai_number"),
  retry: z.boolean(),
  ratePer10Min: z
    .number("invalid_ai_number")
    .int("invalid_ai_number")
    .min(AI_LIMITS.ratePer10Min.min, "invalid_ai_number")
    .max(AI_LIMITS.ratePer10Min.max, "invalid_ai_number"),
  instructions: z.string().trim().max(AI_LIMITS.instructionsMax),
  /** نص الحقل (فواصل أو أسطر) ← قائمة */
  blockedTerms: z
    .string()
    .max(AI_LIMITS.blockedTermsMax * (AI_LIMITS.blockedTermMax + 2))
    .transform(parseBlockedTerms)
    .pipe(
      z
        .array(z.string().max(AI_LIMITS.blockedTermMax, "invalid_ai_terms"))
        .max(AI_LIMITS.blockedTermsMax, "invalid_ai_terms"),
    ),
});
export type AiSettingsFormInput = z.input<typeof aiSettingsSchema>;
export type AiSettingsInput = z.output<typeof aiSettingsSchema>;

/** المفتاح لحاله: بيتعيّن وما بينقرا — بدون مسافات */
export const aiKeySchema = z.object({
  apiKey: z
    .string()
    .trim()
    .min(AI_LIMITS.apiKeyMin, "invalid_ai_key")
    .max(AI_LIMITS.apiKeyMax, "invalid_ai_key")
    .regex(/^\S+$/, "invalid_ai_key"),
});
