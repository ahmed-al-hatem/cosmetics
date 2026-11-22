"use server";

import { updateTag } from "next/cache";
import { tags } from "@/config/cache-tags";
import type { AuthErrorCode } from "@/features/auth/errors";
import { requireAdmin } from "@/features/auth/server/guard";
import { revalidateAllPages, revalidateLocalePath } from "@/i18n/revalidate";
import { type ActionResult, type CommonErrorCode, toActionResult } from "@/utils/action-result";
import type { ContentErrorCode } from "../errors";
import { pageFormSchema, pageIdSchema, pageStatusSchema } from "../schemas";
import { deletePage, discardDraft, savePage, setPageStatus, type StorefrontEffect } from "./write";

/**
 * أكشنات صفحات المحتوى باللوحة. `requireAdmin()` أول شي (قبل Zod)، و `updatedBy` = الأدمن.
 * بعد النجاح: `updateTag(tags.contentPages)` + تجديد الصفحة لحالها، أو كل الصفحات إذا تغيّر
 * الفوتر/الروابط (`StorefrontEffect`). المسودة ما بتجدّد شي — ما تغيّر شي ظاهر.
 */

type Codes = ContentErrorCode | AuthErrorCode | CommonErrorCode;
export type PageResult = ActionResult<void, Codes>;
export type SavePageResult = ActionResult<{ id: number }, Codes>;

function refreshStorefront(effect: StorefrontEffect) {
  if (effect.kind === "none") return;
  updateTag(tags.contentPages);
  if (effect.kind === "all") revalidateAllPages();
  else revalidateLocalePath(effect.path);
}

export async function savePageAction(raw: unknown): Promise<SavePageResult> {
  let result: Awaited<ReturnType<typeof savePage>>;
  try {
    const admin = await requireAdmin();
    const parsed = pageFormSchema.safeParse(raw);
    if (!parsed.success) return toActionResult(parsed.error);
    result = await savePage(parsed.data, admin.id);
  } catch (e) {
    return toActionResult<ContentErrorCode | AuthErrorCode>(e);
  }
  refreshStorefront(result.effect);
  return { ok: true, data: { id: result.id } };
}

export async function setPageStatusAction(raw: unknown): Promise<PageResult> {
  let effect: StorefrontEffect;
  try {
    const admin = await requireAdmin();
    const parsed = pageStatusSchema.safeParse(raw);
    if (!parsed.success) return toActionResult(parsed.error);
    effect = await setPageStatus(parsed.data.id, parsed.data.status, admin.id);
  } catch (e) {
    return toActionResult<ContentErrorCode | AuthErrorCode>(e);
  }
  refreshStorefront(effect);
  return { ok: true, data: undefined };
}

export async function discardPageDraftAction(raw: unknown): Promise<PageResult> {
  try {
    const admin = await requireAdmin();
    const parsed = pageIdSchema.safeParse(raw);
    if (!parsed.success) return toActionResult(parsed.error);
    await discardDraft(parsed.data.id, admin.id);
  } catch (e) {
    return toActionResult<ContentErrorCode | AuthErrorCode>(e);
  }
  return { ok: true, data: undefined };
}

export async function deletePageAction(raw: unknown): Promise<PageResult> {
  let effect: StorefrontEffect;
  try {
    await requireAdmin();
    const parsed = pageIdSchema.safeParse(raw);
    if (!parsed.success) return toActionResult(parsed.error);
    effect = await deletePage(parsed.data.id);
  } catch (e) {
    return toActionResult<ContentErrorCode | AuthErrorCode>(e);
  }
  refreshStorefront(effect);
  return { ok: true, data: undefined };
}
