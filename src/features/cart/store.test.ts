import { beforeEach, describe, expect, it } from "vitest";
import type { StateStorage } from "zustand/middleware";
import { CART_MAX_LINES, CART_MAX_QUANTITY } from "./constants";
import { createCartStore, type CartStore } from "./store";

/** localStorage بالذاكرة — بيئة node بدون jsdom */
function memoryStorage(): StateStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
}

let storage: ReturnType<typeof memoryStorage>;
let store: CartStore;

beforeEach(() => {
  storage = memoryStorage();
  store = createCartStore(() => storage);
});

const items = () => store.getState().items;

describe("cart store", () => {
  it("add يضيف بند جديد بكمية 1 افتراضياً", () => {
    expect(store.getState().add(7)).toBe(true);
    expect(items()).toEqual([{ variantId: 7, quantity: 1 }]);
  });

  it("add لنفس المتغير بيدمج الكمية", () => {
    store.getState().add(7, 2);
    store.getState().add(7, 3);
    expect(items()).toEqual([{ variantId: 7, quantity: 5 }]);
  });

  it(`الكمية ما بتتعدى ${CART_MAX_QUANTITY}`, () => {
    store.getState().add(7, 15);
    store.getState().add(7, 15);
    expect(items()).toEqual([{ variantId: 7, quantity: CART_MAX_QUANTITY }]);
    store.getState().setQuantity(7, 99);
    expect(items()[0]!.quantity).toBe(CART_MAX_QUANTITY);
  });

  it(`ما بيقبل أكتر من ${CART_MAX_LINES} بند، بس بيزيد كمية بند موجود`, () => {
    for (let id = 1; id <= CART_MAX_LINES; id++) store.getState().add(id);
    expect(store.getState().add(999)).toBe(false);
    expect(items()).toHaveLength(CART_MAX_LINES);
    expect(store.getState().add(1)).toBe(true);
    expect(items()[0]).toEqual({ variantId: 1, quantity: 2 });
  });

  it("setQuantity بـ 0 بيحذف، و remove و clear", () => {
    store.getState().add(1);
    store.getState().add(2);
    store.getState().add(3);
    store.getState().setQuantity(1, 0);
    store.getState().remove(2);
    expect(items()).toEqual([{ variantId: 3, quantity: 1 }]);
    store.getState().clear();
    expect(items()).toEqual([]);
  });

  it("applyReduced بيخفّض للمتاح، بيحذف المتاح 0 وغير المتوفر", () => {
    store.getState().add(1, 5);
    store.getState().add(2, 5);
    store.getState().add(3, 5);
    store.getState().add(4, 5);
    store.getState().applyReduced(
      [
        { variantId: 1, available: 2 },
        { variantId: 2, available: 0 },
      ],
      [3],
    );
    expect(items()).toEqual([
      { variantId: 1, quantity: 2 },
      { variantId: 4, quantity: 5 },
    ]);
  });

  it("الـ persist بيخزّن variantId و quantity بس", () => {
    store.getState().add(7, 2);
    const saved = JSON.parse(storage.data.get("cart")!);
    expect(saved).toEqual({ state: { items: [{ variantId: 7, quantity: 2 }] }, version: 1 });
  });

  it("skipHydration: ما بيقرأ الـ storage لحد rehydrate()", async () => {
    storage.data.set(
      "cart",
      JSON.stringify({ state: { items: [{ variantId: 5, quantity: 1 }] }, version: 1 }),
    );
    const fresh = createCartStore(() => storage);
    expect(fresh.getState().items).toEqual([]);
    await fresh.persist.rehydrate();
    expect(fresh.getState().items).toEqual([{ variantId: 5, quantity: 1 }]);
  });

  it("rehydrate بيشيل البنود التالفة وبيدمج المكرر وبيقص الكمية", async () => {
    storage.data.set(
      "cart",
      JSON.stringify({
        state: {
          items: [
            { variantId: 1, quantity: 2 },
            { variantId: 1, quantity: 3 },
            { variantId: "2", quantity: 1 },
            { variantId: 3, quantity: -1 },
            { variantId: 4, quantity: 1.5 },
            { variantId: 5, quantity: 500, price: 1 },
            null,
          ],
        },
        version: 1,
      }),
    );
    await store.persist.rehydrate();
    expect(items()).toEqual([
      { variantId: 1, quantity: 5 },
      { variantId: 5, quantity: CART_MAX_QUANTITY },
    ]);
  });

  it("storage فيه JSON مش array ← سلة فاضية", async () => {
    storage.data.set("cart", JSON.stringify({ state: { items: "x" }, version: 1 }));
    await store.persist.rehydrate();
    expect(items()).toEqual([]);
  });
});
