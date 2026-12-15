"use client";

import { useEffect, useState } from "react";
import { StoreImage } from "@/components/store-image";
import { PackageIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button, buttonVariants } from "@/components/ui/button";
import { CurrencyOnly } from "@/components/price/currency-only";
import { useToast } from "@/components/states/toast";
import { cartStore } from "@/features/cart/store";
import { useCartActions } from "@/features/cart/hooks";
import { Link } from "@/i18n/navigation";
import { cn } from "@/utils/cn";
import { formatTry, formatUsdCents } from "@/utils/format";
import type { ListProduct } from "../listing";

/** مدة حالة "تمت الإضافة" على الزر */
const ADDED_MS = 2000;

/** شبكة المنتجات: 2 → 3 (md) → 4 (lg) → 5 (xl) — DESIGN.md §4 */
export const PRODUCT_IMAGE_SIZES =
  "(max-width: 767px) 50vw, (max-width: 1023px) 33vw, (max-width: 1279px) 25vw, 230px";

/**
 * كرت المنتج — DESIGN.md §6 "Product card"، الشاشة S-List.
 * `action="outline"`: زر بإطار أخضر بدل البرتقالي — "منتجات مشابهة" بصفحة المنتج، حتى يضل
 * البرتقالي لزر الشراء الوحيد بالصفحة (DESIGN.md §1).
 * `headingLevel`: 3 تحت قسم (h2)، و 2 بالقوائم اللي الكروت فيها مباشرة تحت الـ h1 (ترتيب العناوين).
 */
export function ProductCard({
  product,
  priority,
  action = "buy",
  headingLevel = 3,
}: {
  product: ListProduct;
  priority?: boolean;
  action?: "buy" | "outline";
  headingLevel?: 2 | 3;
}) {
  const Heading = headingLevel === 2 ? "h2" : "h3";
  const t = useTranslations("catalog.card");
  const href = { pathname: "/products/[slug]", params: { slug: product.slug } } as const;
  const flag = !product.inStock
    ? { label: t("outOfStock"), className: "bg-foreground-soft" }
    : product.discountPercent !== null
      ? { label: t("discount", { percent: product.discountPercent }), className: "bg-sale-flag" }
      : null;

  return (
    <article className="group/card flex w-full flex-col gap-1.5">
      <Link
        href={href}
        className={cn(
          "relative flex aspect-[6/5] items-center justify-center overflow-hidden rounded-lg transition-[box-shadow] hover:ring-1 hover:ring-border",
          product.inStock ? "bg-surface" : "bg-disabled",
        )}
        // نفس رابط الاسم تحته — مكرّر لقارئ الشاشة والكيبورد، فبيضل للماوس واللمس بس
        tabIndex={-1}
        aria-hidden="true"
      >
        {product.image ? (
          <StoreImage
            src={product.image.url}
            alt={product.image.alt}
            fill
            sizes={PRODUCT_IMAGE_SIZES}
            priority={priority}
            className={cn(
              "object-contain p-2 transition-transform duration-300 motion-safe:group-hover/card:scale-[1.04]",
              !product.inStock && "opacity-60",
            )}
          />
        ) : (
          <PackageIcon
            className="size-12 text-muted-foreground"
            strokeWidth={1.2}
            aria-hidden="true"
          />
        )}
        {flag && (
          <span
            className={cn(
              "absolute start-0 top-0 rounded-ss-lg rounded-ee-lg px-2 py-0.5 text-xs font-bold text-white",
              flag.className,
            )}
          >
            {flag.label}
          </span>
        )}
      </Link>

      <p className="text-xs text-muted-foreground">{product.categoryName}</p>
      <Heading className="line-clamp-2 h-10 text-sm leading-5 font-normal text-foreground-soft">
        <Link href={href} className="group-hover/card:text-foreground hover:underline">
          {product.name}
        </Link>
      </Heading>

      {/* السعرين بالـ HTML، والظاهر حسب زر العملة (CSS — الصفحة بتضل ●) */}
      <CurrencyOnly currency="TRY">
        <CardPrice
          product={product}
          main={formatTry(product.priceTry)}
          old={product.compareAtTry === null ? null : formatTry(product.compareAtTry)}
          alt={formatUsdCents(product.priceUsdCents)}
        />
      </CurrencyOnly>
      <CurrencyOnly currency="USD">
        <CardPrice
          product={product}
          main={formatUsdCents(product.priceUsdCents)}
          old={
            product.compareAtUsdCents === null ? null : formatUsdCents(product.compareAtUsdCents)
          }
          alt={formatTry(product.priceTry)}
        />
      </CurrencyOnly>

      <CardAction product={product} href={href} variant={action} />
    </article>
  );
}

/** السعر (17px) + القديم مشطوب + العملة التانية تقريبية (12px) — DESIGN.md §6 */
function CardPrice({
  product,
  main,
  old,
  alt,
}: {
  product: ListProduct;
  main: string;
  old: string | null;
  alt: string;
}) {
  const t = useTranslations("catalog.card");
  return (
    <>
      <div className="flex flex-wrap items-baseline gap-x-1.5">
        {product.priceFrom && (
          <span className="text-xs text-muted-foreground">{t("priceFrom")}</span>
        )}
        <span
          dir="ltr"
          className={cn(
            "text-[17px] leading-6 font-bold whitespace-nowrap",
            old !== null ? "text-sale" : "text-foreground",
          )}
        >
          {main}
        </span>
        {old !== null && (
          <s
            dir="ltr"
            className="text-caption whitespace-nowrap text-muted-foreground"
            aria-label={`${t("oldPrice")}: ${old}`}
          >
            {old}
          </s>
        )}
      </div>
      <p dir="ltr" className="text-end text-xs text-muted-foreground">
        ≈ {alt}
      </p>
    </>
  );
}

function CardAction({
  product,
  href,
  variant,
}: {
  product: ListProduct;
  href: { pathname: "/products/[slug]"; params: { slug: string } };
  variant: "buy" | "outline";
}) {
  const t = useTranslations("catalog.card");
  const toast = useToast();
  const { add } = useCartActions();
  const [added, setAdded] = useState(false);

  useEffect(() => {
    if (!added) return;
    const id = setTimeout(() => setAdded(false), ADDED_MS);
    return () => clearTimeout(id);
  }, [added]);

  if (!product.inStock) {
    return (
      <Button
        variant={variant === "buy" ? "buy" : "neutral"}
        size="default"
        disabled
        className="mt-auto w-full disabled:text-disabled-foreground"
      >
        {t("outOfStock")}
      </Button>
    );
  }

  // أكتر من متغير ← الاختيار بصفحة المنتج
  if (product.variantId === null) {
    return (
      <Link
        href={href}
        className={cn(buttonVariants({ variant, size: "default" }), "mt-auto w-full")}
      >
        {t("chooseOption")}
      </Link>
    );
  }

  const variantId = product.variantId;
  async function onAdd() {
    // نقرة قبل ما السلة تنقرا من localStorage كانت رح تنمسح بالـ rehydrate
    if (!cartStore.persist.hasHydrated()) await cartStore.persist.rehydrate();
    if (add(variantId)) setAdded(true);
    else toast.error(t("cartFull"));
  }

  return (
    <>
      <Button
        variant={added ? "default" : variant}
        size="default"
        className="mt-auto w-full"
        onClick={onAdd}
      >
        {added ? t("added") : t("add")}
      </Button>
      <span role="status" className="sr-only">
        {added ? t("addedStatus", { name: product.name }) : ""}
      </span>
    </>
  );
}
