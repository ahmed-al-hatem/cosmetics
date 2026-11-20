import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import { CatalogNav } from "@/components/admin/catalog-nav";
import { Button } from "@/components/ui/button";
import { parseAdminProductsQuery } from "@/features/catalog/admin";
import { AdminProductsPage } from "@/features/catalog/components/admin-products-page";
import { listAdminProducts } from "@/features/catalog/server/admin-products";
import { initLocale } from "@/i18n/locale";
import { Link } from "@/i18n/navigation";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "admin.products" });
  return { title: t("title") };
}

/** قائمة المنتجات — ƒ. الحماية بالـ layout (requireAdminPage) */
export default async function AdminProductsRoute({ params, searchParams }: Props) {
  await initLocale(params);
  const t = await getTranslations("admin.products");
  const query = parseAdminProductsQuery(await searchParams);
  const list = await listAdminProducts(query);

  return (
    <>
      <AdminPageHeader
        title={t("title")}
        aside={
          <Button asChild size="default" className="max-md:hidden">
            <Link href="/admin/products/new">{t("new")}</Link>
          </Button>
        }
      />
      <CatalogNav current="products" />
      <main>
        <AdminProductsPage query={query} list={list} />
      </main>
    </>
  );
}
