import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { customerAddresses, districts } from "@/db/schema";
import { AccountError, MAX_ADDRESSES } from "@/features/account/errors";
import type { SaveAddressInput } from "@/features/account/schemas";
import { createOrder } from "@/features/orders/server/create-order";
import {
  type Catalog,
  checkoutInput,
  cleanup,
  createCatalog,
  createTestUser,
  getOrder,
} from "@/test/fixtures";
import {
  deleteAddress,
  listAccountOrders,
  listAddresses,
  saveAddress,
  setDefaultAddress,
} from "./account";

const ISTANBUL = 34;
const ANKARA = 6;

let catalog: Catalog;
let alice: string;
let bob: string;
let istanbulDistrict: number;
let ankaraDistrict: number;

function address(overrides: Partial<SaveAddressInput> = {}): SaveAddressInput {
  return {
    fullName: "Alice Test",
    phone: "+905551112233",
    provinceId: ISTANBUL,
    districtId: istanbulDistrict,
    neighborhood: "Test Mah.",
    street: "Test Sok.",
    buildingNo: "7",
    isDefault: false,
    ...overrides,
  };
}

async function expectAccountError(promise: Promise<unknown>, code: string) {
  await expect(promise).rejects.toSatisfy((e) => e instanceof AccountError && e.code === code);
}

beforeAll(async () => {
  [catalog, alice, bob] = await Promise.all([
    createCatalog([{ stock: 50 }]),
    createTestUser("customer"),
    createTestUser("customer"),
  ]);
  const [ist, ank] = await Promise.all([
    db.select({ id: districts.id }).from(districts).where(eq(districts.provinceId, ISTANBUL)),
    db.select({ id: districts.id }).from(districts).where(eq(districts.provinceId, ANKARA)),
  ]);
  istanbulDistrict = ist[0]!.id;
  ankaraDistrict = ank[0]!.id;
});

afterAll(async () => {
  await cleanup([catalog], [alice, bob]); // العناوين بتنحذف بالـ cascade
});

describe("حساب الزبون", () => {
  it("الطلب من الحساب مع «احفظ العنوان» ← أول عنوان وافتراضي، والطلب بحسابه بس", async () => {
    const input = await checkoutInput({
      items: [{ variantId: catalog.variantIds[0], quantity: 1 }],
    });
    if (input.address.kind !== "new") throw new Error("fixture");
    input.address.saveToAccount = true;
    const mine = await createOrder(input, { userId: alice, clientIp: null });
    // طلب ضيف (نفس المنتج) — ما بيظهر بأي حساب
    await createOrder(
      await checkoutInput({ items: [{ variantId: catalog.variantIds[0], quantity: 1 }] }),
      { userId: null, clientIp: null },
    );

    const aliceOrders = await listAccountOrders(alice);
    expect(aliceOrders.map((o) => o.orderNumber)).toEqual([mine.orderNumber]);
    expect(aliceOrders[0]).toMatchObject({ itemCount: 1, totalTry: mine.totalTry });
    expect(await listAccountOrders(bob)).toEqual([]);

    const saved = await listAddresses(alice);
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ isDefault: true, phone: input.customer.phone });
    expect(await listAddresses(bob)).toEqual([]);
  });

  it("عنوان محفوظ بالـ checkout ← نسخته بالطلب؛ عنوان زبون تاني ← ADDRESS_INVALID", async () => {
    const id = await saveAddress(
      alice,
      address({ provinceId: ANKARA, districtId: ankaraDistrict, fullName: "Alice Ankara" }),
    );
    const input = await checkoutInput({
      items: [{ variantId: catalog.variantIds[0], quantity: 1 }],
    });
    const savedInput = { ...input, address: { kind: "saved" as const, addressId: id } };

    const order = await createOrder(savedInput, { userId: alice, clientIp: null });
    const row = await getOrder(order.orderId);
    expect(row.shippingProvinceId).toBe(ANKARA);
    expect(row.shippingAddress).toMatchObject({
      fullName: "Alice Ankara",
      districtId: ankaraDistrict,
    });

    await expect(
      createOrder(
        { ...savedInput, idempotencyKey: crypto.randomUUID() },
        { userId: bob, clientIp: null },
      ),
    ).rejects.toMatchObject({ code: "ADDRESS_INVALID" });
  });

  it("زبون تاني ما بيقدر يعدّل أو يحذف أو يغيّر الافتراضي لعنوانك", async () => {
    const [target] = await listAddresses(alice);
    await expectAccountError(saveAddress(bob, address({ id: target!.id })), "ADDRESS_NOT_FOUND");
    await expectAccountError(deleteAddress(bob, target!.id), "ADDRESS_NOT_FOUND");
    await expectAccountError(setDefaultAddress(bob, target!.id), "ADDRESS_NOT_FOUND");

    const [after] = await db
      .select()
      .from(customerAddresses)
      .where(eq(customerAddresses.id, target!.id));
    expect(after).toMatchObject({ userId: alice, fullName: target!.fullName });
  });

  it("افتراضي واحد دايماً: الترقية، والحذف بيرقّي غيره", async () => {
    const before = await listAddresses(alice);
    const oldDefault = before.find((a) => a.isDefault)!;
    const promoted = await saveAddress(alice, address({ isDefault: true, label: "الشغل" }));

    let all = await listAddresses(alice);
    expect(all.filter((a) => a.isDefault).map((a) => a.id)).toEqual([promoted]);

    await setDefaultAddress(alice, oldDefault.id);
    all = await listAddresses(alice);
    expect(all.filter((a) => a.isDefault).map((a) => a.id)).toEqual([oldDefault.id]);

    await deleteAddress(alice, oldDefault.id);
    all = await listAddresses(alice);
    expect(all.filter((a) => a.isDefault)).toHaveLength(1);
    expect(all.some((a) => a.id === oldDefault.id)).toBe(false);
  });

  it("المنطقة لازم تتبع الولاية", async () => {
    await expectAccountError(
      saveAddress(alice, address({ provinceId: ISTANBUL, districtId: ankaraDistrict })),
      "DISTRICT_MISMATCH",
    );
  });

  it(`الحد ${MAX_ADDRESSES} عناوين ← ADDRESS_LIMIT`, async () => {
    const existing = (await listAddresses(alice)).length;
    for (let i = existing; i < MAX_ADDRESSES; i++) await saveAddress(alice, address());
    await expectAccountError(saveAddress(alice, address()), "ADDRESS_LIMIT");
    expect(await listAddresses(alice)).toHaveLength(MAX_ADDRESSES);
  });
});
