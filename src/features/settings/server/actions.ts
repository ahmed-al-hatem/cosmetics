"use server";

import { and, eq, sql } from "drizzle-orm";
import { updateTag } from "next/cache";
import { after } from "next/server";
import { getLocale } from "next-intl/server";
import { db } from "@/db";
import { users } from "@/db/schema";
import { requireAdmin } from "@/features/auth/server/guard";
import { isActiveAdmin } from "@/features/auth/roles";
import {
  addAdminSchema,
  adminIdSchema,
  bankAccountIdSchema,
  bankAccountSchema,
  homeBannerSchema,
  settingsFormSchema,
  storeProfileSchema,
  telegramTestSchema,
} from "@/features/settings/schemas";
import { SettingsError, type SettingsErrorCode } from "@/features/settings/errors";
import type { AuthErrorCode } from "@/features/auth/errors";
import { tags } from "@/config/cache-tags";
import { serverEnv } from "@/config/env";
import { auth } from "@/lib/auth";
import { getStorage, publicUrl } from "@/lib/storage";
import type { ImageErrorCode } from "@/features/catalog/errors";
import { processBannerImage } from "@/features/catalog/server/images";
import { isEmailConfigured } from "@/lib/email";
import { sendTelegram } from "@/lib/telegram";
import { getPathname } from "@/i18n/navigation";
import { revalidateAllPages } from "@/i18n/revalidate";
import { formatDateTime } from "@/utils/format";
import { type ActionResult, type CommonErrorCode, toActionResult } from "@/utils/action-result";
import { deleteBankAccount, saveBankAccount } from "./bank-accounts";
import { updateHomeBanner } from "./home-banner";
import { saveSettings } from "./save-settings";
import { updateStoreProfile } from "./store-profile";

type Result<T = void> = ActionResult<T, SettingsErrorCode | AuthErrorCode | CommonErrorCode>;

export type UpdateStoreProfileResult = ActionResult<void, AuthErrorCode | CommonErrorCode>;

/** بيانات المتجر لحالها (الصفحة بتستعمل saveSettingsAction). كل صفحات المتجر بتتحدّث */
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

export type UpdateHomeBannerResult = ActionResult<void, AuthErrorCode | CommonErrorCode>;

/** بانر الرئيسية لحاله. الرئيسية بتتحدّث بالـ tag `settings` */
export async function updateHomeBannerAction(raw: unknown): Promise<UpdateHomeBannerResult> {
  try {
    const admin = await requireAdmin();
    const parsed = homeBannerSchema.safeParse(raw);
    if (!parsed.success) return toActionResult(parsed.error);

    await updateHomeBanner(admin.id, parsed.data);
  } catch (e) {
    return toActionResult<AuthErrorCode>(e);
  }

  updateTag(tags.settings);
  return { ok: true, data: undefined };
}

/**
 * فورم صفحة الإعدادات كله (شريط «حفظ التغييرات»). سعر صرف جديد ← صف جديد. بيانات المتجر
 * بالفوتر بكل صفحة، فكل الصفحات بتتجدّد (`revalidateAllPages`) مع الـ tags.
 */
export async function saveSettingsAction(raw: unknown): Promise<Result<{ rateChanged: boolean }>> {
  let rateChanged: boolean;
  let removedImageKey: string | null;
  try {
    const admin = await requireAdmin();
    const parsed = settingsFormSchema.safeParse(raw);
    if (!parsed.success) return toActionResult(parsed.error);

    ({ rateChanged, removedImageKey } = await saveSettings(admin.id, parsed.data));
  } catch (e) {
    return toActionResult<AuthErrorCode>(e);
  }

  updateTag(tags.settings);
  if (rateChanged) updateTag(tags.exchangeRate);
  revalidateAllPages();
  if (removedImageKey) {
    const key = removedImageKey;
    after(() =>
      getStorage()
        .delete("public", key)
        .catch((e) => console.error("banner image delete failed", e)),
    );
  }
  return { ok: true, data: { rateChanged } };
}

export type UploadBannerImageResult = ActionResult<
  { key: string; url: string },
  ImageErrorCode | AuthErrorCode | CommonErrorCode
>;

/**
 * صورة بانر الرئيسية لحظة اختيارها (الواجهة بتصغّرها قبل) ← `banners/<uuid>.webp`. ما بتنربط
 * بالبانر إلا بحفظ الإعدادات؛ صورة ما انحفظت بتضل يتيمة (متل صور المنتجات).
 */
export async function uploadBannerImageAction(
  formData: FormData,
): Promise<UploadBannerImageResult> {
  try {
    await requireAdmin();
    const file = formData.get("file");
    if (!(file instanceof File)) return { ok: false, code: "INVALID_INPUT" };
    const image = await processBannerImage(new Uint8Array(await file.arrayBuffer()));
    return { ok: true, data: { key: image.storageKey, url: publicUrl(image.storageKey) } };
  } catch (e) {
    return toActionResult<ImageErrorCode | AuthErrorCode>(e);
  }
}

/** إضافة أو تعديل حساب بنكي. صفحة الطلب ƒ — ما بدها revalidate */
export async function saveBankAccountAction(raw: unknown): Promise<Result<{ id: number }>> {
  try {
    await requireAdmin();
    const parsed = bankAccountSchema.safeParse(raw);
    if (!parsed.success) return toActionResult(parsed.error);

    return { ok: true, data: { id: await saveBankAccount(parsed.data) } };
  } catch (e) {
    return toActionResult<SettingsErrorCode | AuthErrorCode>(e);
  }
}

export async function deleteBankAccountAction(raw: unknown): Promise<Result> {
  try {
    await requireAdmin();
    const parsed = bankAccountIdSchema.safeParse(raw);
    if (!parsed.success) return toActionResult(parsed.error);

    await deleteBankAccount(parsed.data.id);
    return { ok: true, data: undefined };
  } catch (e) {
    return toActionResult<SettingsErrorCode | AuthErrorCode>(e);
  }
}

/** رسالة تجريبية للـ chat id المكتوب بالفورم (حتى قبل الحفظ) */
export async function sendTelegramTestAction(raw: unknown): Promise<Result> {
  try {
    const admin = await requireAdmin();
    const parsed = telegramTestSchema.safeParse(raw);
    if (!parsed.success) return toActionResult(parsed.error);
    if (!serverEnv.TELEGRAM_BOT_TOKEN) throw new SettingsError("TELEGRAM_NOT_CONFIGURED");

    try {
      await sendTelegram(
        parsed.data.chatId,
        `✅ رسالة تجريبية من لوحة SAM Kozmetik\n${admin.name} · ${formatDateTime(new Date())}`,
      );
    } catch (e) {
      console.error("telegram test failed", e);
      throw new SettingsError("TELEGRAM_FAILED");
    }
    return { ok: true, data: undefined };
  } catch (e) {
    return toActionResult<SettingsErrorCode | AuthErrorCode>(e);
  }
}

/**
 * رابط إعادة تعيين كلمة السر لأدمن تاني (owner، 2026-11-20): نفس إيميل «نسيت كلمة السر» —
 * ما حدا بيشوف ولا بيحدد كلمة سر غيره.
 */
export async function sendAdminPasswordResetAction(raw: unknown): Promise<Result> {
  try {
    const admin = await requireAdmin();
    const parsed = adminIdSchema.safeParse(raw);
    if (!parsed.success) return toActionResult(parsed.error);
    if (parsed.data.userId === admin.id) throw new SettingsError("ADMIN_SELF");

    const [target] = await db
      .select({ email: users.email, role: users.role, banned: users.banned })
      .from(users)
      .where(and(eq(users.id, parsed.data.userId), eq(users.role, "admin")));
    if (!target || !isActiveAdmin(target)) throw new SettingsError("ADMIN_NOT_FOUND");
    if (!isEmailConfigured()) throw new SettingsError("EMAIL_NOT_CONFIGURED");

    const locale = await getLocale();
    await auth.api.requestPasswordReset({
      body: { email: target.email, redirectTo: getPathname({ href: "/reset-password", locale }) },
    });
    return { ok: true, data: undefined };
  } catch (e) {
    return toActionResult<SettingsErrorCode | AuthErrorCode>(e);
  }
}

/**
 * إضافة أدمن (owner، 2026-11-24): بيرقّي حساب موجود بالإيميل. الشخص بيعمل حسابه من /register
 * بكلمة سره هو — ما حدا بيحدد كلمة سر غيره. حساب موقوف بيرجع فعّال (الإضافة قرار صريح).
 * الصلاحية بتنقرا من الـ DB بكل طلب، فبيفوت على /admin فوراً بدون تسجيل دخول جديد.
 */
export async function addAdminAction(raw: unknown): Promise<Result<{ name: string }>> {
  try {
    await requireAdmin();
    const parsed = addAdminSchema.safeParse(raw);
    if (!parsed.success) return toActionResult(parsed.error);

    const [target] = await db
      .select({ id: users.id, name: users.name, role: users.role, banned: users.banned })
      .from(users)
      .where(eq(sql`lower(${users.email})`, parsed.data.email));
    if (!target) throw new SettingsError("ADMIN_ACCOUNT_NOT_FOUND");
    if (isActiveAdmin(target)) throw new SettingsError("ADMIN_ALREADY");

    await db
      .update(users)
      .set({ role: "admin", banned: false, banReason: null, banExpires: null })
      .where(eq(users.id, target.id));
    return { ok: true, data: { name: target.name } };
  } catch (e) {
    return toActionResult<SettingsErrorCode | AuthErrorCode>(e);
  }
}
