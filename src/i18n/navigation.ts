import { createNavigation } from "next-intl/navigation";
import { routing } from "./routing";

/**
 * المصدر الوحيد للروابط والتحويلات الداخلية — بيترجم المسار حسب اللغة.
 * `next/link` و redirect/useRouter/usePathname من `next/navigation` ممنوعين برا هالملف (ESLint).
 */
export const { Link, redirect, permanentRedirect, useRouter, usePathname, getPathname } =
  createNavigation(routing);
