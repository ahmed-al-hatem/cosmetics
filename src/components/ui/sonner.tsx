"use client";

import { Toaster as Sonner, type ToasterProps } from "sonner";

/**
 * مكان الـ toasts — DESIGN.md §7: واحد بنفس الوقت، أسفل الشاشة فوق شريط التبويبات.
 * شكل الـ toast نفسه بـ `@/components/states/toast` (useToast) — مش `toast()` مباشرة.
 */
function Toaster(props: ToasterProps) {
  return (
    <Sonner
      position="bottom-center"
      visibleToasts={1}
      dir="auto"
      // فوق شريط التبويبات (64px) على الموبايل
      mobileOffset={{ bottom: 76, left: 12, right: 12 }}
      offset={{ bottom: 24 }}
      {...props}
    />
  );
}

export { Toaster };
