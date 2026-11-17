"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { MinusIcon, PlusIcon, Share2Icon } from "lucide-react";
import { useTranslations } from "next-intl";
import { CurrencyOnly } from "@/components/price/currency-only";
import { Banner } from "@/components/states/banner";
import { useToast } from "@/components/states/toast";
import { Button, buttonVariants } from "@/components/ui/button";
import { CART_MAX_QUANTITY } from "@/features/cart/constants";
import { useCartActions, useCartHydrated, useCartItems } from "@/features/cart/hooks";
import { cartStore } from "@/features/cart/store";
import { Link, useRouter } from "@/i18n/navigation";
import { cn } from "@/utils/cn";
import { formatTry, formatUsdCents } from "@/utils/format";
import {
  initialVariantIndex,
  maxLineQuantity,
  planAdd,
  type ProductDetail,
  type StockLevel,
} from "../product";
import { ProductGallery } from "./product-gallery";

/** مدة حالة "تمت الإضافة للسلة" على الزر (التصميم: 1.4 ثانية) */
const ADDED_MS = 1400;

const STATUS_CLASS: Record<StockLevel, string> = {
  in: "text-primary",
  low: "text-warning-foreground",
  out: "text-muted-foreground",
};

/**
 * صفحة المنتج التفاعلية — S-Product / S-OutOfStock / S-Toast. الـ HTML كامل من السيرفر
 * (الاسم، الأسعار بالعملتين، المتغيرات)؛ بالمتصفح: اختيار المتغير والصورة، الكمية، الإضافة للسلة.
 * السلة بتخزّن `{ variantId, quantity }` بس — السعر بيرجع يتحسب بالسيرفر بالسلة والطلب.
 *
 * التخطيط: موبايل عمود واحد وشريط شراء ثابت أسفل الشاشة؛ من lg المعرض بالبداية والتفاصيل
 * بالنهاية والشريط جوا العمود (DESIGN.md §4).
 */
export function ProductView({
  product,
  url,
  whatsappHref,
  notes,
}: {
  product: ProductDetail;
  /** الرابط المطلق (canonical) للمشاركة */
  url: string;
  /** "اسأل عن التوفر" — null إذا ما في واتساب للمتجر */
  whatsappHref: string | null;
  /** ملاحظات الشحن والدفع (server component) */
  notes: ReactNode;
}) {
  const t = useTranslations("catalog.product");
  const tCard = useTranslations("catalog.card");
  const toast = useToast();
  const router = useRouter();
  const { add, setQuantity } = useCartActions();
  const hydrated = useCartHydrated();
  const items = useCartItems();

  const [variantIndex, setVariantIndex] = useState(() => initialVariantIndex(product.variants));
  const [imageIndex, setImageIndex] = useState(0);
  const [quantity, setQty] = useState(1);
  const [justAdded, setJustAdded] = useState(false);

  const variant = product.variants[variantIndex];
  const max = maxLineQuantity(variant.available);
  const outOfStock = variant.available <= 0;
  const productOutOfStock = product.variants.every((v) => v.available <= 0);
  const inCart = hydrated ? (items.find((i) => i.variantId === variant.id)?.quantity ?? 0) : 0;
  const multi = product.variants.length > 1;

  useEffect(() => {
    if (!justAdded) return;
    const id = setTimeout(() => setJustAdded(false), ADDED_MS);
    return () => clearTimeout(id);
  }, [justAdded]);

  function selectVariant(index: number) {
    setVariantIndex(index);
    setQty(1);
    setJustAdded(false);
    // صورة خاصة بهالمتغير (درجة لون مثلاً) ← بتصير الصورة الظاهرة
    const own = product.images.findIndex((img) => img.variantId === product.variants[index].id);
    if (own >= 0) setImageIndex(own);
  }

  const viewCart = { label: t("viewCart"), onClick: () => router.push("/cart") };

  async function onAdd() {
    // نقرة قبل ما السلة تنقرا من localStorage كانت رح تنمسح بالـ rehydrate
    if (!cartStore.persist.hasHydrated()) await cartStore.persist.rehydrate();
    const have = cartStore.getState().items.find((i) => i.variantId === variant.id)?.quantity ?? 0;
    const plan = planAdd(have, quantity, variant.available);

    if (plan.next > have) {
      if (have === 0) {
        if (!add(variant.id, plan.next)) {
          toast.error(tCard("cartFull"));
          return;
        }
      } else {
        setQuantity(variant.id, plan.next);
      }
    }
    setQty(1);
    if (plan.capped) {
      toast.show(t("reachedMax", { count: max }), viewCart);
    } else {
      setJustAdded(true);
      toast.show(t("added"), viewCart);
    }
  }

  async function onShare() {
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title: product.name, url });
        return;
      } catch (e) {
        // المستخدم سكّر قائمة المشاركة — مش خطأ
        if (e instanceof DOMException && e.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      toast.show(t("linkCopied"));
    } catch {
      toast.error(t("shareFailed"));
    }
  }

  const flag =
    !outOfStock && variant.discountPercent !== null
      ? tCard("discount", { percent: variant.discountPercent })
      : null;

  const infoRows: { key: string; label: string; value: ReactNode }[] = [
    { key: "category", label: t("info.category"), value: product.category.name },
    ...(product.brand
      ? [
          {
            key: "brand",
            label: t("info.brand"),
            value: product.brandSlug ? (
              <Link
                href={{ pathname: "/brands/[slug]", params: { slug: product.brandSlug } }}
                className="text-link underline underline-offset-4 hover:text-link-hover"
              >
                {product.brand}
              </Link>
            ) : (
              product.brand
            ),
          },
        ]
      : []),
    ...(variant.label ? [{ key: "size", label: t("info.size"), value: variant.label }] : []),
    ...(variant.sku
      ? [{ key: "sku", label: t("info.sku"), value: <span dir="ltr">{variant.sku}</span> }]
      : []),
  ];

  return (
    <div className="flex flex-col gap-3.5 lg:grid lg:grid-cols-2 lg:items-start lg:gap-8">
      <div className="lg:sticky lg:top-32">
        <ProductGallery
          images={product.images}
          index={imageIndex}
          onSelect={setImageIndex}
          flag={flag}
          dimmed={productOutOfStock}
        />
      </div>

      <div className="flex flex-col gap-3.5">
        <h1 className="text-xl leading-snug font-bold lg:text-title">{product.name}</h1>

        <div className="flex items-center justify-between gap-2">
          <p
            className={cn(
              "flex items-center gap-1.5 text-sm font-bold",
              STATUS_CLASS[variant.stock],
            )}
          >
            <span aria-hidden="true" className="size-2 rounded-full bg-current" />
            {t(`status.${variant.stock}`)}
          </p>
          <button
            type="button"
            onClick={onShare}
            className="flex min-h-11 cursor-pointer items-center gap-1.5 px-1 text-sm text-link hover:text-link-hover"
          >
            <Share2Icon className="size-[18px]" strokeWidth={1.8} aria-hidden="true" />
            {t("share")}
          </button>
        </div>

        {/* السعرين بالـ HTML، والظاهر حسب زر العملة (CSS — الصفحة بتضل ●) */}
        <CurrencyOnly currency="TRY">
          <MainPrice
            main={formatTry(variant.priceTry)}
            old={variant.compareAtTry === null ? null : formatTry(variant.compareAtTry)}
            alt={formatUsdCents(variant.priceUsdCents)}
          />
        </CurrencyOnly>
        <CurrencyOnly currency="USD">
          <MainPrice
            main={formatUsdCents(variant.priceUsdCents)}
            old={
              variant.compareAtUsdCents === null ? null : formatUsdCents(variant.compareAtUsdCents)
            }
            alt={formatTry(variant.priceTry)}
          />
        </CurrencyOnly>

        {multi && (
          <div role="group" aria-labelledby="variant-label" className="flex flex-col gap-2">
            <p id="variant-label" className="text-sm font-bold">
              {t("variants")}
            </p>
            <div className="flex flex-wrap gap-2">
              {product.variants.map((v, i) => {
                const on = i === variantIndex;
                const oos = v.available <= 0;
                return (
                  <button
                    key={v.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => selectVariant(i)}
                    className={cn(
                      "flex min-h-16 min-w-[104px] cursor-pointer flex-col items-start gap-0.5 rounded-lg px-3 py-2 text-start transition-colors",
                      on ? "border-2 border-primary" : "border border-faint",
                      oos ? "bg-disabled-field" : "bg-background",
                    )}
                  >
                    <span className="text-caption">{v.label ?? product.name}</span>
                    <span dir="ltr" className="text-sm font-bold">
                      <CurrencyOnly currency="TRY">{formatTry(v.priceTry)}</CurrencyOnly>
                      <CurrencyOnly currency="USD">{formatUsdCents(v.priceUsdCents)}</CurrencyOnly>
                    </span>
                    {oos && (
                      <span className="text-xs text-muted-foreground">
                        {t("variantUnavailable")}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {variant.stock === "low" && (
          <Banner tone="warning">{t("lowStock", { count: variant.available })}</Banner>
        )}
        {outOfStock && (
          <p role="status" className="rounded-lg bg-disabled px-3 py-2.5 text-sm leading-relaxed">
            {multi && !productOutOfStock ? t("outOfStockVariant") : t("outOfStockProduct")}
          </p>
        )}

        {!outOfStock && (
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-3">
              <p id="qty-label" className="text-sm font-bold">
                {t("quantity")}
              </p>
              <div
                role="group"
                aria-labelledby="qty-label"
                className="flex h-12 w-[148px] items-center justify-between rounded-full border border-input px-0.5"
              >
                <StepButton
                  label={t("decrease")}
                  disabled={quantity <= 1}
                  onClick={() => setQty((q) => Math.max(1, q - 1))}
                >
                  <MinusIcon aria-hidden="true" />
                </StepButton>
                <span aria-live="polite" className="text-base font-bold">
                  {quantity}
                </span>
                <StepButton
                  label={t("increase")}
                  disabled={quantity >= max}
                  onClick={() => setQty((q) => Math.min(max, q + 1))}
                >
                  <PlusIcon aria-hidden="true" />
                </StepButton>
              </div>
            </div>
            {quantity >= max && (
              <p className="text-caption text-muted-foreground">
                {max < CART_MAX_QUANTITY ? t("maxStock") : t("maxLine")}
              </p>
            )}
          </div>
        )}

        <BuyBar>
          {inCart > 0 && !outOfStock && (
            <div className="flex items-center justify-between gap-2 text-caption text-foreground-soft">
              <span>{t("inCart", { count: inCart })}</span>
              <button
                type="button"
                onClick={viewCart.onClick}
                className="min-h-11 cursor-pointer text-sm font-bold text-link underline underline-offset-4 hover:text-link-hover"
              >
                {t("viewCart")}
              </button>
            </div>
          )}
          {outOfStock ? (
            <>
              <Button variant="buy" disabled className="w-full">
                {t("unavailable")}
              </Button>
              {whatsappHref && (
                <a
                  href={whatsappHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={cn(buttonVariants({ variant: "outline" }), "w-full")}
                >
                  {t("askWhatsapp")}
                </a>
              )}
            </>
          ) : (
            <Button variant={justAdded ? "default" : "buy"} className="w-full" onClick={onAdd}>
              {justAdded ? (
                t("addedButton")
              ) : (
                <>
                  {t("add")}
                  <span aria-hidden="true">·</span>
                  <span dir="ltr">
                    <CurrencyOnly currency="TRY">
                      {formatTry(variant.priceTry * quantity)}
                    </CurrencyOnly>
                    <CurrencyOnly currency="USD">
                      {formatUsdCents(variant.priceUsdCents * quantity)}
                    </CurrencyOnly>
                  </span>
                </>
              )}
            </Button>
          )}
          <span role="status" className="sr-only">
            {justAdded ? tCard("addedStatus", { name: product.name }) : ""}
          </span>
        </BuyBar>

        {notes}

        <section aria-labelledby="info-title" className="flex flex-col gap-2">
          <h2 id="info-title" className="text-lg leading-snug font-bold">
            {t("info.title")}
          </h2>
          <dl className="flex flex-col text-sm">
            {infoRows.map((row) => (
              <div
                key={row.key}
                className="flex justify-between gap-3 border-b border-border py-2.5"
              >
                <dt className="text-muted-foreground">{row.label}</dt>
                <dd className="text-end">{row.value}</dd>
              </div>
            ))}
          </dl>
        </section>
      </div>
    </div>
  );
}

function StepButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="flex size-11 cursor-pointer items-center justify-center rounded-full text-foreground transition-colors disabled:cursor-not-allowed disabled:bg-disabled-field disabled:text-faint [&_svg]:size-5"
    >
      {children}
    </button>
  );
}

/**
 * شريط الشراء: ثابت أسفل الشاشة على الموبايل (بدل التبويبات — DESIGN.md §4)، وجوا عمود
 * التفاصيل من lg. ارتفاعه بـ `--buy-bar-h` على `<html>`: الـ layout بيترك مساحته تحت الفوتر،
 * والـ toast بيطلع فوقه (`components/ui/sonner.tsx`).
 */
function BuyBar({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const root = document.documentElement;
    const update = () => {
      const fixed = getComputedStyle(el).position === "fixed";
      root.style.setProperty("--buy-bar-h", `${fixed ? el.offsetHeight : 0}px`);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    window.addEventListener("resize", update);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", update);
      root.style.removeProperty("--buy-bar-h");
    };
  }, []);

  return (
    <div
      ref={ref}
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background px-3 pt-2.5 pb-[calc(14px+env(safe-area-inset-bottom))] shadow-buy-bar md:px-4 lg:static lg:z-auto lg:border-0 lg:p-0 lg:shadow-none"
    >
      <div className="mx-auto flex max-w-6xl flex-col gap-2">{children}</div>
    </div>
  );
}

/** السعر الكبير + القديم مشطوب + العملة التانية تقريبية مع "الدفع بالليرة" */
function MainPrice({ main, old, alt }: { main: string; old: string | null; alt: string }) {
  const t = useTranslations("catalog.product");
  const tCard = useTranslations("catalog.card");
  return (
    <div className="flex flex-col gap-0.5">
      <div className="flex flex-wrap items-baseline gap-2">
        <span
          dir="ltr"
          className={cn(
            "text-2xl leading-[30px] font-bold whitespace-nowrap",
            old !== null ? "text-sale" : "text-foreground",
          )}
        >
          {main}
        </span>
        {old !== null && (
          <s
            dir="ltr"
            className="text-[15px] whitespace-nowrap text-muted-foreground"
            aria-label={`${tCard("oldPrice")}: ${old}`}
          >
            {old}
          </s>
        )}
      </div>
      <p className="text-caption text-muted-foreground">
        <span dir="ltr">≈ {alt}</span> · {t("payInTry")}
      </p>
    </div>
  );
}
