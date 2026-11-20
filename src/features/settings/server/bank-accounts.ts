import "server-only";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { bankAccounts } from "@/db/schema";
import type { BankAccountInput } from "@/features/settings/schemas";
import { SettingsError } from "@/features/settings/errors";

/** إضافة أو تعديل حساب بنكي. الجديد بآخر القائمة */
export async function saveBankAccount(input: BankAccountInput): Promise<number> {
  const { id, ...values } = input;
  if (id) {
    const [row] = await db
      .update(bankAccounts)
      .set({ ...values, updatedAt: sql`now()` })
      .where(eq(bankAccounts.id, id))
      .returning({ id: bankAccounts.id });
    if (!row) throw new SettingsError("BANK_ACCOUNT_NOT_FOUND");
    return row.id;
  }
  const [row] = await db
    .insert(bankAccounts)
    .values({
      ...values,
      sortOrder: sql`(select coalesce(max(${bankAccounts.sortOrder}), 0) + 10 from ${bankAccounts})`,
    })
    .returning({ id: bankAccounts.id });
  return row!.id;
}

/** حذف نهائي — ما في طلب بيأشّر عليه (صفحة الطلب بتقرأ الحسابات الفعّالة وقت العرض) */
export async function deleteBankAccount(id: number): Promise<void> {
  const rows = await db
    .delete(bankAccounts)
    .where(eq(bankAccounts.id, id))
    .returning({ id: bankAccounts.id });
  if (rows.length === 0) throw new SettingsError("BANK_ACCOUNT_NOT_FOUND");
}
