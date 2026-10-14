import { createStore } from "zustand/vanilla";
import { createJSONStorage, persist, type StateStorage } from "zustand/middleware";
import { CART_MAX_LINES, CART_MAX_QUANTITY } from "./constants";

/**
 * السلة بالمتصفح: `{ variantId, quantity }` بس — ممنوع سعر أو اسم (السيرفر بيسعّر عبر priceCartAction).
 * `skipHydration`: الـ store بيبلش فاضي بالسيرفر وبالكلاينت، و `useCartHydrated()` بيقرأ localStorage
 * بعد الـ mount، فما في hydration mismatch.
 */

export type CartLine = { variantId: number; quantity: number };

export type CartState = {
  items: CartLine[];
  /** false = السلة مليانة (CART_MAX_LINES) والمتغير مش فيها */
  add: (variantId: number, quantity?: number) => boolean;
  /** 0 أو أقل ← حذف */
  setQuantity: (variantId: number, quantity: number) => void;
  remove: (variantId: number) => void;
  clear: () => void;
  /** مزامنة بعد priceCartAction أو OUT_OF_STOCK من createOrderAction */
  applyReduced: (
    reduced: { variantId: number; available: number }[],
    unavailable?: number[],
  ) => void;
};

const clampQuantity = (n: number) => Math.min(Math.max(Math.trunc(n), 0), CART_MAX_QUANTITY);

/** localStorage بيقدر الزبون يعدّله — منقبل بس البنود السليمة، ومندمج المكرر */
export function sanitizeItems(raw: unknown): CartLine[] {
  if (!Array.isArray(raw)) return [];
  const merged = new Map<number, number>();
  for (const entry of raw) {
    const { variantId, quantity } = (entry ?? {}) as Partial<CartLine>;
    if (!Number.isSafeInteger(variantId) || variantId! <= 0) continue;
    if (!Number.isSafeInteger(quantity) || quantity! <= 0) continue;
    if (!merged.has(variantId!) && merged.size >= CART_MAX_LINES) continue;
    merged.set(variantId!, clampQuantity((merged.get(variantId!) ?? 0) + quantity!));
  }
  return [...merged].map(([variantId, quantity]) => ({ variantId, quantity }));
}

export function createCartStore(getStorage: () => StateStorage) {
  return createStore<CartState>()(
    persist(
      (set, get) => ({
        items: [],

        add: (variantId, quantity = 1) => {
          const items = get().items;
          const existing = items.find((i) => i.variantId === variantId);
          if (!existing && items.length >= CART_MAX_LINES) return false;
          const next = clampQuantity((existing?.quantity ?? 0) + quantity);
          if (next === 0) return false;
          set({
            items: existing
              ? items.map((i) => (i.variantId === variantId ? { variantId, quantity: next } : i))
              : [...items, { variantId, quantity: next }],
          });
          return true;
        },

        setQuantity: (variantId, quantity) => {
          const next = clampQuantity(quantity);
          set((s) => ({
            items:
              next === 0
                ? s.items.filter((i) => i.variantId !== variantId)
                : s.items.map((i) =>
                    i.variantId === variantId ? { variantId, quantity: next } : i,
                  ),
          }));
        },

        remove: (variantId) =>
          set((s) => ({ items: s.items.filter((i) => i.variantId !== variantId) })),

        clear: () => set({ items: [] }),

        applyReduced: (reduced, unavailable = []) => {
          const gone = new Set(unavailable);
          const available = new Map(reduced.map((r) => [r.variantId, clampQuantity(r.available)]));
          set((s) => ({
            items: s.items.flatMap((i) => {
              if (gone.has(i.variantId)) return [];
              const max = available.get(i.variantId);
              if (max === undefined) return [i];
              return max === 0
                ? []
                : [{ variantId: i.variantId, quantity: Math.min(i.quantity, max) }];
            }),
          }));
        },
      }),
      {
        name: "cart",
        version: 1,
        skipHydration: true,
        storage: createJSONStorage(getStorage),
        partialize: ({ items }) => ({ items }),
        merge: (persisted, current) => ({
          ...current,
          items: sanitizeItems((persisted as { items?: unknown } | undefined)?.items),
        }),
      },
    ),
  );
}

export type CartStore = ReturnType<typeof createCartStore>;

/** النسخة الوحيدة بالتطبيق. بالسيرفر `window` مش موجود ← createJSONStorage بيتجاهل الـ storage */
export const cartStore = createCartStore(() => window.localStorage);
