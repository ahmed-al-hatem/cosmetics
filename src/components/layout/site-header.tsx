import { ShoppingCartIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { CartBadge } from "@/features/cart/components/cart-badge";
import { Link } from "@/i18n/navigation";
import { HeaderNav } from "./header-nav";
import { ShippingStrip } from "./shipping-strip";

/**
 * رأس المتجر الثابت: شريط الشحن (40px) + الشريط الأخضر (56px، 64px من lg) — DESIGN.md §4.
 * الموبايل: الاسم بالبداية والسلة بالنهاية. سطح المكتب: روابط التبويبات بالنص.
 * الصفحات الداخلية (منتج، سلة، دفع) بتبدّل الاسم بزر رجوع + عنوان بجلساتها.
 */
export function SiteHeader({
  storeName,
  freeShippingThresholdTry,
}: {
  storeName: string;
  freeShippingThresholdTry: number | null;
}) {
  const t = useTranslations("site.header");

  return (
    <header className="sticky top-0 z-30">
      <ShippingStrip thresholdTry={freeShippingThresholdTry} />
      <div className="bg-primary text-primary-foreground shadow-bar">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-2 px-2 md:px-4 lg:h-16 lg:px-6">
          <Link
            href="/"
            className="inline-flex min-h-11 items-center rounded-lg px-2 text-xl leading-snug font-bold"
          >
            {/* الاسم لاتيني (SAM Kozmetik) — LTR حتى ما تنقلب الكلمات */}
            <span dir="auto">{storeName}</span>
          </Link>

          <HeaderNav />

          <Link
            href="/cart"
            aria-label={t("cart")}
            className="relative flex size-11 items-center justify-center rounded-full transition-colors hover:bg-white/10"
          >
            <ShoppingCartIcon className="size-6" strokeWidth={1.8} aria-hidden="true" />
            <CartBadge tone="onBrand" className="absolute end-0 top-0.5" />
          </Link>
        </div>
      </div>
    </header>
  );
}
