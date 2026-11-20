import { ShoppingCartIcon, UserRoundIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { CartBadge } from "@/features/cart/components/cart-badge";
import type { Currency } from "@/config/site";
import { Link } from "@/i18n/navigation";
import { HeaderBrand } from "./header-brand";
import { HeaderNav } from "./header-nav";
import { ShippingStrip } from "./shipping-strip";

/**
 * رأس المتجر الثابت: شريط الشحن (40px) + الشريط الأخضر (56px، 64px من lg) — DESIGN.md §4.
 * الموبايل: الاسم بالبداية والحساب والسلة بالنهاية (الحساب بدون جلسة ← /login). سطح المكتب: روابط التبويبات بالنص.
 * الصفحات الداخلية (`INNER_PAGES`) بتبدّل الاسم بزر رجوع + عنوان على الموبايل (`HeaderBrand`).
 */
export function SiteHeader({
  storeName,
  freeShippingThresholdTry,
  defaultCurrencyOther,
}: {
  storeName: string;
  freeShippingThresholdTry: number | null;
  defaultCurrencyOther: Currency;
}) {
  const t = useTranslations("site.header");

  return (
    <header className="sticky top-0 z-30">
      <ShippingStrip
        thresholdTry={freeShippingThresholdTry}
        defaultCurrencyOther={defaultCurrencyOther}
      />
      <div className="bg-primary text-primary-foreground shadow-bar">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-2 px-2 md:px-4 lg:h-16 lg:px-6">
          <HeaderBrand storeName={storeName} />

          <HeaderNav />

          <div className="flex items-center">
            <Link
              href="/account"
              aria-label={t("account")}
              className="flex size-11 items-center justify-center rounded-full transition-colors hover:bg-white/10"
            >
              <UserRoundIcon className="size-6" strokeWidth={1.8} aria-hidden="true" />
            </Link>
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
      </div>
    </header>
  );
}
