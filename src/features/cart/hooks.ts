import { useEffect, useSyncExternalStore } from "react";
import { useStore } from "zustand";
import { useShallow } from "zustand/react/shallow";
import { cartStore, type CartState } from "./store";

/** القراءة من localStorage بتصير مرة وحدة بالتطبيق، بعد أول mount */
let rehydrateStarted = false;

const subscribeHydration = (onChange: () => void) => cartStore.persist.onFinishHydration(onChange);

/**
 * false بالسيرفر وبأول render بالكلاينت (نفس الـ HTML ← بدون hydration mismatch)،
 * true بعد ما السلة تنقرا من localStorage. أي مكون بيعرض محتوى السلة بيستناه.
 */
export function useCartHydrated(): boolean {
  useEffect(() => {
    if (rehydrateStarted) return;
    rehydrateStarted = true;
    void cartStore.persist.rehydrate();
  }, []);
  return useSyncExternalStore(
    subscribeHydration,
    () => cartStore.persist.hasHydrated(),
    () => false,
  );
}

export function useCartItems() {
  return useStore(cartStore, (s) => s.items);
}

/** مجموع الكميات (قيمة primitive، فما بيعيد الرسم إلا إذا تغيّر الرقم) */
export function useCartCount(): number {
  return useStore(cartStore, (s) => s.items.reduce((n, i) => n + i.quantity, 0));
}

export function useCartActions(): Pick<
  CartState,
  "add" | "setQuantity" | "remove" | "clear" | "applyReduced"
> {
  return useStore(
    cartStore,
    useShallow((s) => ({
      add: s.add,
      setQuantity: s.setQuantity,
      remove: s.remove,
      clear: s.clear,
      applyReduced: s.applyReduced,
    })),
  );
}
