"use server";

import { updateTag } from "next/cache";
import { requireAdmin } from "@/features/auth/server/guard";
import { storeProfileSchema } from "@/features/settings/schemas";
import type { AuthErrorCode } from "@/features/auth/errors";
import { tags } from "@/config/cache-tags";
import { type ActionResult, type CommonErrorCode, toActionResult } from "@/utils/action-result";
import { updateStoreProfile } from "./store-profile";

export type UpdateStoreProfileResult = ActionResult<void, AuthErrorCode | CommonErrorCode>;

/** لوحة الإعدادات (لسا ما في UI). كل صفحات المتجر اللي بتقرأ getStoreProfile بتتحدّث */
export async function updateStoreProfileAction(raw: unknown): Promise<UpdateStoreProfileResult> {
  try {
    const admin = await requireAdmin();
    const parsed = storeProfileSchema.safeParse(raw);
    if (!parsed.success) return toActionResult(parsed.error);

    await updateStoreProfile(admin.id, parsed.data);
  } catch (e) {
    return toActionResult<AuthErrorCode>(e);
  }

  updateTag(tags.settings);
  return { ok: true, data: undefined };
}
