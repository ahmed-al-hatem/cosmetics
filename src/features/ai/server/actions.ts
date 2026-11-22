"use server";

import { updateTag } from "next/cache";
import { tags } from "@/config/cache-tags";
import type { AuthErrorCode } from "@/features/auth/errors";
import { requireAdmin } from "@/features/auth/server/guard";
import type { AiSettingsErrorCode } from "@/features/ai/errors";
import { aiKeySchema, aiSettingsSchema } from "@/features/ai/schemas";
import { type ActionResult, type CommonErrorCode, toActionResult } from "@/utils/action-result";
import {
  clearAiKey,
  saveAiSettings,
  setAiKey,
  testAiConnection,
  type AiTestResult,
} from "./settings";

type Codes = AiSettingsErrorCode | AuthErrorCode | CommonErrorCode;

/**
 * إعدادات المساعد الذكي (`/admin/settings/ai`). أدمن بس، `updatedBy` على صف `settings.ai`،
 * و `updateTag(aiSettings)` حتى المساعد ياخد القيم الجديدة فوراً (صفحات المتجر ما بتتأثر).
 * المفتاح ما بيرجع بأي رد — بيتعيّن أو بينحذف بس.
 */

export async function saveAiSettingsAction(raw: unknown): Promise<ActionResult<void, Codes>> {
  try {
    const admin = await requireAdmin();
    const parsed = aiSettingsSchema.safeParse(raw);
    if (!parsed.success) return toActionResult(parsed.error);
    await saveAiSettings(parsed.data, admin.id);
  } catch (e) {
    return toActionResult(e);
  }
  updateTag(tags.aiSettings);
  return { ok: true, data: undefined };
}

export async function setAiKeyAction(raw: unknown): Promise<ActionResult<void, Codes>> {
  try {
    const admin = await requireAdmin();
    const parsed = aiKeySchema.safeParse(raw);
    if (!parsed.success) return toActionResult(parsed.error);
    await setAiKey(parsed.data.apiKey, admin.id);
  } catch (e) {
    return toActionResult(e);
  }
  updateTag(tags.aiSettings);
  return { ok: true, data: undefined };
}

export async function clearAiKeyAction(): Promise<ActionResult<void, Codes>> {
  try {
    const admin = await requireAdmin();
    await clearAiKey(admin.id);
  } catch (e) {
    return toActionResult(e);
  }
  updateTag(tags.aiSettings);
  return { ok: true, data: undefined };
}

export async function testAiConnectionAction(): Promise<ActionResult<AiTestResult, Codes>> {
  try {
    const admin = await requireAdmin();
    return { ok: true, data: await testAiConnection(admin.id) };
  } catch (e) {
    return toActionResult(e);
  }
}
