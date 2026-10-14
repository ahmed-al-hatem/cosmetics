import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/** دمج classNames مع حل تعارضات Tailwind (آخر واحد بيربح) — الـ alias تبع shadcn بـ components.json */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
