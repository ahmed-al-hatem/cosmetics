import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import { SignOutButton } from "@/features/auth/components/sign-out-button";
import { AdminOverviewPage } from "@/features/overview/components/admin-overview-page";
import { parseOverviewRange } from "@/features/overview/overview";
import { loadOverview } from "@/features/overview/server/overview";
import { initLocale } from "@/i18n/locale";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "admin.home" });
  return { title: t("title") };
}

/** نظرة عامة — ƒ (`?range=today|week|month`). الحماية بالـ layout (requireAdminPage) */
export default async function AdminHomePage({ params, searchParams }: Props) {
  await initLocale(params);
  const t = await getTranslations("admin.home");
  const data = await loadOverview(parseOverviewRange(await searchParams));

  return (
    <>
      <AdminPageHeader title={t("title")} />
      <main>
        <AdminOverviewPage data={data} />
        {/* الخروج هون للموبايل (على سطح المكتب بالقائمة الجانبية) */}
        <div className="px-3 pb-4 md:hidden">
          <SignOutButton />
        </div>
      </main>
    </>
  );
}
