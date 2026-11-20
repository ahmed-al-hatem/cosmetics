import "server-only";
import { and, count, desc, eq, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { customerAddresses, districts, orderItems, orders, provinces, users } from "@/db/schema";
import { AccountError, MAX_ADDRESSES } from "@/features/account/errors";
import type { SaveAddressInput } from "@/features/account/schemas";

/**
 * بيانات حساب الزبون. **كل دالة بتاخد `userId` من الجلسة** (requireUser) وكل query مقيّد فيه —
 * عنوان أو طلب زبون تاني = ما إله وجود (`ADDRESS_NOT_FOUND`، ما منكشف إنه موجود).
 */

export type SavedAddress = {
  id: number;
  label: string | null;
  fullName: string;
  phone: string;
  provinceId: number;
  /** «إسطنبول — İstanbul» متل قائمة الـ checkout */
  provinceLabel: string;
  districtId: number;
  districtName: string;
  neighborhood: string;
  street: string;
  buildingNo: string;
  apartmentNo: string | null;
  postalCode: string | null;
  directions: string | null;
  isDefault: boolean;
};

/** العناوين: الافتراضي أول، بعدين الأحدث تعديلاً */
export async function listAddresses(userId: string): Promise<SavedAddress[]> {
  const rows = await db
    .select({
      a: customerAddresses,
      provinceName: provinces.name,
      provinceNameAr: provinces.nameAr,
      districtName: districts.name,
    })
    .from(customerAddresses)
    .innerJoin(provinces, eq(provinces.id, customerAddresses.provinceId))
    .innerJoin(districts, eq(districts.id, customerAddresses.districtId))
    .where(eq(customerAddresses.userId, userId))
    .orderBy(desc(customerAddresses.isDefault), desc(customerAddresses.updatedAt));

  return rows.map(({ a, provinceName, provinceNameAr, districtName }) => ({
    id: a.id,
    label: a.label,
    fullName: a.fullName,
    phone: a.phone,
    provinceId: a.provinceId,
    provinceLabel: provinceNameAr ? `${provinceNameAr} — ${provinceName}` : provinceName,
    districtId: a.districtId,
    districtName,
    neighborhood: a.neighborhood,
    street: a.street,
    buildingNo: a.buildingNo,
    apartmentNo: a.apartmentNo,
    postalCode: a.postalCode,
    directions: a.directions,
    isDefault: a.isDefault,
  }));
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** قفل صف الزبون — عمليات العناوين لنفس الزبون بالترتيب (الحد والافتراضي ما بيتلخبطوا) */
async function lockUser(tx: Tx, userId: string) {
  await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for("update");
}

async function clearDefault(tx: Tx, userId: string) {
  await tx
    .update(customerAddresses)
    .set({ isDefault: false })
    .where(and(eq(customerAddresses.userId, userId), eq(customerAddresses.isDefault, true)));
}

/**
 * إضافة (بدون `id`) أو تعديل عنوان. أول عنوان = الافتراضي؛ `isDefault` بيرقّي العنوان بس
 * (العنوان الافتراضي ما بيتشال إلا لما غيره يصير افتراضي — دايماً في واحد).
 */
export async function saveAddress(userId: string, input: SaveAddressInput): Promise<number> {
  const [district] = await db
    .select({ id: districts.id })
    .from(districts)
    .where(and(eq(districts.id, input.districtId), eq(districts.provinceId, input.provinceId)));
  if (!district) throw new AccountError("DISTRICT_MISMATCH");

  const values = {
    label: input.label || null,
    fullName: input.fullName,
    phone: input.phone,
    provinceId: input.provinceId,
    districtId: input.districtId,
    neighborhood: input.neighborhood,
    street: input.street,
    buildingNo: input.buildingNo,
    apartmentNo: input.apartmentNo || null,
    postalCode: input.postalCode || null,
    directions: input.directions || null,
  };

  return db.transaction(async (tx) => {
    await lockUser(tx, userId);

    if (input.id === undefined) {
      const [{ n }] = await tx
        .select({ n: count() })
        .from(customerAddresses)
        .where(eq(customerAddresses.userId, userId));
      if (n >= MAX_ADDRESSES) throw new AccountError("ADDRESS_LIMIT");

      const isDefault = input.isDefault || n === 0;
      if (isDefault) await clearDefault(tx, userId);
      const [row] = await tx
        .insert(customerAddresses)
        .values({ ...values, userId, isDefault })
        .returning({ id: customerAddresses.id });
      return row!.id;
    }

    const [existing] = await tx
      .select({ id: customerAddresses.id, isDefault: customerAddresses.isDefault })
      .from(customerAddresses)
      .where(and(eq(customerAddresses.id, input.id), eq(customerAddresses.userId, userId)));
    if (!existing) throw new AccountError("ADDRESS_NOT_FOUND");

    const promote = input.isDefault && !existing.isDefault;
    if (promote) await clearDefault(tx, userId);
    await tx
      .update(customerAddresses)
      .set({ ...values, ...(promote ? { isDefault: true } : {}) })
      .where(and(eq(customerAddresses.id, input.id), eq(customerAddresses.userId, userId)));
    return input.id;
  });
}

/** حذف عنوان. إذا كان الافتراضي ← الأحدث تعديلاً من الباقي بيصير الافتراضي */
export async function deleteAddress(userId: string, addressId: number): Promise<void> {
  await db.transaction(async (tx) => {
    await lockUser(tx, userId);
    const [deleted] = await tx
      .delete(customerAddresses)
      .where(and(eq(customerAddresses.id, addressId), eq(customerAddresses.userId, userId)))
      .returning({ isDefault: customerAddresses.isDefault });
    if (!deleted) throw new AccountError("ADDRESS_NOT_FOUND");
    if (!deleted.isDefault) return;

    const [next] = await tx
      .select({ id: customerAddresses.id })
      .from(customerAddresses)
      .where(eq(customerAddresses.userId, userId))
      .orderBy(desc(customerAddresses.updatedAt))
      .limit(1);
    if (next) {
      await tx
        .update(customerAddresses)
        .set({ isDefault: true })
        .where(eq(customerAddresses.id, next.id));
    }
  });
}

export async function setDefaultAddress(userId: string, addressId: number): Promise<void> {
  await db.transaction(async (tx) => {
    await lockUser(tx, userId);
    const [row] = await tx
      .select({ id: customerAddresses.id })
      .from(customerAddresses)
      .where(and(eq(customerAddresses.id, addressId), eq(customerAddresses.userId, userId)));
    if (!row) throw new AccountError("ADDRESS_NOT_FOUND");
    await tx
      .update(customerAddresses)
      .set({ isDefault: false })
      .where(and(eq(customerAddresses.userId, userId), ne(customerAddresses.id, addressId)));
    await tx
      .update(customerAddresses)
      .set({ isDefault: true })
      .where(eq(customerAddresses.id, addressId));
  });
}

export type AccountOrder = {
  orderNumber: number;
  trackingToken: string;
  status: (typeof orders.$inferSelect)["status"];
  totalTry: number;
  itemCount: number;
  createdAt: Date;
};

/** آخر طلبات الزبون (اللي عملها وهو مسجّل دخول — `orders.user_id`)، الأحدث أول */
export async function listAccountOrders(userId: string, limit = 50): Promise<AccountOrder[]> {
  return db
    .select({
      orderNumber: orders.orderNumber,
      trackingToken: orders.trackingToken,
      status: orders.status,
      totalTry: orders.totalTry,
      itemCount: sql<number>`coalesce(sum(${orderItems.quantity}), 0)::int`,
      createdAt: orders.createdAt,
    })
    .from(orders)
    .leftJoin(orderItems, eq(orderItems.orderId, orders.id))
    .where(eq(orders.userId, userId))
    .groupBy(orders.id)
    .orderBy(desc(orders.createdAt))
    .limit(limit);
}
