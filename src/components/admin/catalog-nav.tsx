import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { cn } from "@/utils/cn";

const SECTIONS = [
  { key: "products", href: "/admin/products" },
  { key: "categories", href: "/admin/categories" },
  { key: "brands", href: "/admin/brands" },
] as const;

/**
 * المنتجات / التصنيفات / الماركات — قسم واحد بقائمة اللوحة (التصميم ما فيه بند للتصنيفات)،
 * وهالشريط بيتنقّل بينهم بأول الصفحة.
 */
export async function CatalogNav({ current }: { current: (typeof SECTIONS)[number]["key"] }) {
  const t = await getTranslations("admin.catalogNav");
  return (
    <nav aria-label={t("label")} className="px-3 pt-3 md:px-6 md:pt-4">
      <ul className="flex w-fit gap-1 rounded-full bg-muted p-1">
        {SECTIONS.map((s) => {
          const on = s.key === current;
          return (
            <li key={s.key}>
              <Link
                href={s.href}
                aria-current={on ? "page" : undefined}
                className={cn(
                  "flex h-10 items-center rounded-full px-4 text-sm transition-colors",
                  on
                    ? "bg-background font-bold text-foreground shadow-sm"
                    : "text-foreground-soft hover:text-foreground",
                )}
              >
                {t(s.key)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
