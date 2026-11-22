import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import { Badge } from "@/components/ui/badge";
import { AdminPageEditor } from "@/features/content/components/admin-page-editor";
import { PAGE_STATUS_TONE } from "@/features/content/components/admin-pages-list";
import { loadAdminPage } from "@/features/content/server/pages";
import { initLocale } from "@/i18n/locale";

type Props = { params: Promise<{ locale: string; id: string }> };

async function load(params: Props["params"]) {
  const { id } = await params;
  const n = /^\d{1,9}$/.test(id) ? Number(id) : NaN;
  const page = Number.isSafeInteger(n) ? await loadAdminPage(n) : null;
  if (!page) notFound();
  return page;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  await initLocale(params);
  const page = await load(params);
  return { title: page.draftTitle ?? page.title };
}

/** تعديل صفحة محتوى — ƒ. الحماية بالـ layout (requireAdminPage) */
export default async function AdminEditPageRoute({ params }: Props) {
  await initLocale(params);
  const [t, page] = await Promise.all([getTranslations("admin.pages"), load(params)]);
  return (
    <>
      <AdminPageHeader
        title={page.draftTitle ?? page.title}
        backHref="/admin/pages"
        aside={<Badge variant={PAGE_STATUS_TONE[page.status]}>{t(`status.${page.status}`)}</Badge>}
      />
      <main>
        <AdminPageEditor key={page.updatedAt.toISOString()} page={page} />
      </main>
    </>
  );
}
