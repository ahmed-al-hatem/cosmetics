import { SearchIcon, SearchXIcon } from "lucide-react";
import type { Locale } from "next-intl";
import { getTranslations } from "next-intl/server";
import { EmptyState } from "@/components/states/empty-state";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import type { ListProduct } from "../listing";
import { ProductListing } from "./product-listing";
import { SearchForm } from "./search-form";

/**
 * نتائج البحث (`/search?q=`) — الشاشة S-List بنتائج مرتّبة بالتشابه ("الأقرب")، أو S-NoResults.
 * بدون سؤال: المربع لحاله مع تلميح. Server component؛ القائمة نفسها client (ترتيب وصفحات بالرابط).
 */
export async function SearchPage({
  locale,
  query,
  products,
}: {
  locale: Locale;
  /** السؤال كما كتبه الزائر (مقصوص) — "" إذا ما في */
  query: string;
  products: ListProduct[];
}) {
  const t = await getTranslations("search");

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-3 px-3 pt-3 pb-6 md:px-4 lg:px-6">
      <h1 className="text-title leading-snug font-bold">
        {query ? t("resultsTitle", { query }) : t("title")}
      </h1>
      <SearchForm locale={locale} id="q-search" defaultValue={query} autoFocus={!query} />

      {!query ? (
        <EmptyState icon={SearchIcon} title={t("prompt.title")} description={t("prompt.text")} />
      ) : products.length === 0 ? (
        <EmptyState
          icon={SearchXIcon}
          title={t("empty.title", { query })}
          description={t("empty.text")}
          action={
            <Link href="/products" className={buttonVariants({ variant: "outline" })}>
              {t("empty.browseAll")}
            </Link>
          }
        />
      ) : (
        <ProductListing products={products} chips={[]} showBrowseAll search />
      )}
    </main>
  );
}
