import type { ReactNode } from "react";
import { getTranslations } from "next-intl/server";
import { SignOutButton } from "@/features/auth/components/sign-out-button";
import { AdminBottomTabs, AdminSidebarNav, type AdminNavBadges } from "./admin-nav";

/**
 * هيكل اللوحة (canvas `Admin` / `AdminMobile`): قائمة جانبية خضرا على سطح المكتب (`md`+)،
 * وعلى الموبايل كل صفحة إلها شريطها الأخضر فوق (`AdminPageHeader`) وتبويبات تحت.
 */
export async function AdminShell({
  admin,
  badges,
  children,
}: {
  admin: { name: string; email: string };
  badges: AdminNavBadges;
  children: ReactNode;
}) {
  const t = await getTranslations("admin.shell");
  const initial = (admin.name.trim() || admin.email).charAt(0).toUpperCase();

  return (
    <div className="flex min-h-dvh bg-admin-canvas text-foreground">
      <aside className="sticky top-0 hidden h-dvh w-[232px] shrink-0 flex-col gap-5 bg-primary px-3.5 py-5 text-primary-foreground md:flex">
        <div className="flex flex-col gap-0.5 px-2">
          <span dir="ltr" className="text-start text-xl font-bold rtl:text-end">
            {t("brand")}
          </span>
          <span className="text-xs">{t("subtitle")}</span>
        </div>
        <AdminSidebarNav badges={badges} />
        <div className="mt-auto flex items-center gap-2.5 rounded-lg bg-white/12 p-3">
          <span
            aria-hidden="true"
            className="flex size-9 shrink-0 items-center justify-center rounded-full bg-background font-bold text-primary"
          >
            {initial}
          </span>
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="truncate font-bold" dir="auto">
              {admin.name}
            </span>
            <span className="text-xs">{t("role")}</span>
          </span>
          <SignOutButton
            appearance="icon"
            className="text-primary-foreground hover:bg-white/12 hover:text-primary-foreground"
          />
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {children}
        <AdminBottomTabs badges={badges} />
      </div>
    </div>
  );
}
