"use server";

import { addressIdSchema, saveAddressSchema } from "@/features/account/schemas";
import type { AccountErrorCode } from "@/features/account/errors";
import type { AuthErrorCode } from "@/features/auth/errors";
import { getSession, requireUser } from "@/features/auth/server/guard";
import { type ActionResult, type CommonErrorCode, toActionResult } from "@/utils/action-result";
import {
  deleteAddress,
  listAddresses,
  type SavedAddress,
  saveAddress,
  setDefaultAddress,
} from "./account";

type Codes = AccountErrorCode | AuthErrorCode | CommonErrorCode;

/** إضافة أو تعديل عنوان بالحساب. الواجهة بتعمل router.refresh() بعد النجاح (/account ƒ) */
export async function saveAddressAction(
  raw: unknown,
): Promise<ActionResult<{ id: number }, Codes>> {
  try {
    const user = await requireUser();
    const parsed = saveAddressSchema.safeParse(raw);
    if (!parsed.success) return toActionResult(parsed.error);
    return { ok: true, data: { id: await saveAddress(user.id, parsed.data) } };
  } catch (e) {
    return toActionResult<AccountErrorCode | AuthErrorCode>(e);
  }
}

export async function deleteAddressAction(raw: unknown): Promise<ActionResult<void, Codes>> {
  try {
    const user = await requireUser();
    const parsed = addressIdSchema.safeParse(raw);
    if (!parsed.success) return toActionResult(parsed.error);
    await deleteAddress(user.id, parsed.data);
    return { ok: true, data: undefined };
  } catch (e) {
    return toActionResult<AccountErrorCode | AuthErrorCode>(e);
  }
}

export async function setDefaultAddressAction(raw: unknown): Promise<ActionResult<void, Codes>> {
  try {
    const user = await requireUser();
    const parsed = addressIdSchema.safeParse(raw);
    if (!parsed.success) return toActionResult(parsed.error);
    await setDefaultAddress(user.id, parsed.data);
    return { ok: true, data: undefined };
  } catch (e) {
    return toActionResult<AccountErrorCode | AuthErrorCode>(e);
  }
}

export type CheckoutAccount =
  { signedIn: false } | { signedIn: true; name: string; addresses: SavedAddress[] };

/**
 * للـ checkout (صفحة ● ← الحساب بالمتصفح بعد التحميل): مسجّل دخول؟ وعناوينه المحفوظة.
 * ضيف ← `{ signedIn: false }` (مش خطأ).
 */
export async function getCheckoutAccountAction(): Promise<CheckoutAccount> {
  const session = await getSession();
  if (!session) return { signedIn: false };
  return {
    signedIn: true,
    name: session.user.name,
    addresses: await listAddresses(session.user.id),
  };
}
