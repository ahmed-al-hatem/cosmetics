"use client";

import { useState, type ReactNode } from "react";
import { StoreImage } from "@/components/store-image";
import {
  CheckIcon,
  MinusIcon,
  PackageIcon,
  PlusIcon,
  ShoppingCartIcon,
  Trash2Icon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { BuyBar } from "@/components/layout/buy-bar";
import { CurrencyOnly } from "@/components/price/currency-only";
import { Banner } from "@/components/states/banner";
import { EmptyState } from "@/components/states/empty-state";
import { useToast } from "@/components/states/toast";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { CART_MAX_QUANTITY } from "@/features/cart/constants";
import { useCartActions, useCartHydrated, useCartItems } from "@/features/cart/hooks";
import type { PricedCart, PricedCartLine } from "@/features/cart/server/price-cart";
import { Link } from "@/i18n/navigation";
import { cn } from "@/utils/cn";
import { formatTry, formatUsdCents } from "@/utils/format";
import { useCartPricing } from "@/features/cart/use-cart-pricing";

/** الاسم مع الحجم — متغيرين من نفس المنتج بالسلة بيتميّزوا بقارئ الشاشة ونافذة الإزالة */
function fullName(line: PricedCartLine): string {
  return line.label ? `${line.name} (${line.label})` : line.name;
}

/** مبلغ بالعملتين — الظاهر حسب زر العملة (CSS، بدون قراءة العملة بالكلاينت) */
function Money({ tryAmount, usdCents }: { tryAmount: number; usdCents: number }) {
  return (
    <span dir="ltr" className="whitespace-nowrap">
      <CurrencyOnly currency="TRY">{formatTry(tryAmount)}</CurrencyOnly>
      <CurrencyOnly currency="USD">{formatUsdCents(usdCents)}</CurrencyOnly>
    </span>
  );
}

/**
 * صفحة السلة — S-Cart / S-Confirm / S-EmptyCart. ما بترسم شي من السلة قبل `useCartHydrated()`
 * (السيرفر والـ HTML الثابت بيشوفوا سلة فاضية). الأسعار كلها من `priceCartAction` (نفس منطق
 * createOrder)؛ الكمية الظاهرة من الـ store فوراً، والمبالغ بتتحدّث لما يرجع التسعير.
 *
 * التخطيط: موبايل عمود واحد، والإجمالي وزر "إتمام الطلب" بشريط ثابت أسفل الشاشة؛ من lg البنود
 * بالبداية والملخص كرت ثابت بالنهاية (DESIGN.md §4).
 */
export function CartView({ note }: { note: string | null }) {
  const t = useTranslations("cart");
  const hydrated = useCartHydrated();
  const items = useCartItems();
  const { add, setQuantity, remove } = useCartActions();
  const toast = useToast();
  const { data, status, updated, dismissUpdated, retry } = useCartPricing(hydrated ? items : null);
  const [confirm, setConfirm] = useState<{ variantId: number; name: string } | null>(null);

  if (!hydrated) return <CartSkeleton label={t("loading")} />;

  const updatedNote = updated && (
    <Banner
      tone="warning"
      action={
        <button
          type="button"
          aria-label={t("closeNote")}
          onClick={dismissUpdated}
          className="flex size-11 cursor-pointer items-center justify-center text-lg"
        >
          ×
        </button>
      }
    >
      {t("updated")}
    </Banner>
  );

  if (items.length === 0) {
    return (
      <div className="flex flex-col gap-3">
        {updatedNote}
        <EmptyState
          as="h1"
          icon={ShoppingCartIcon}
          title={t("empty.title")}
          description={t("empty.description")}
          action={
            <Link href="/products" className={buttonVariants({ size: "lg" })}>
              {t("empty.action")}
            </Link>
          }
        />
      </div>
    );
  }

  const byId = new Map(data?.lines.map((l) => [l.variantId, l]));
  const busy = status === "loading";

  function removeLine(variantId: number) {
    const quantity = items.find((i) => i.variantId === variantId)?.quantity ?? 0;
    remove(variantId);
    setConfirm(null);
    toast.show(t("removed"), { label: t("undo"), onClick: () => add(variantId, quantity) });
  }

  return (
    <div className="flex flex-col gap-3 lg:grid lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start lg:gap-8">
      <section aria-labelledby="cart-title" className="flex flex-col gap-3">
        <h1
          id="cart-title"
          className="sr-only md:not-sr-only md:text-title md:leading-snug md:font-bold"
        >
          {t("title")}
        </h1>
        {updatedNote}
        {status === "error" && (
          <Banner
            tone="error"
            action={
              <Button variant="link" className="min-h-11 px-2 font-bold" onClick={retry}>
                {t("retry")}
              </Button>
            }
          >
            {t("priceFailed")}
          </Banner>
        )}
        {data && <FreeShipping cart={data} />}

        <ul aria-busy={busy} className="flex flex-col">
          {items.map((item) => {
            const line = byId.get(item.variantId);
            return (
              <li key={item.variantId} className="border-b border-border py-3 first:pt-0">
                {line ? (
                  <CartLine
                    line={line}
                    quantity={item.quantity}
                    stale={busy}
                    onDecrease={() =>
                      item.quantity <= 1
                        ? setConfirm({ variantId: line.variantId, name: fullName(line) })
                        : setQuantity(line.variantId, item.quantity - 1)
                    }
                    onIncrease={() =>
                      setQuantity(line.variantId, Math.min(item.quantity + 1, line.maxQuantity))
                    }
                    onRemove={() => setConfirm({ variantId: line.variantId, name: fullName(line) })}
                  />
                ) : (
                  <LineSkeleton />
                )}
              </li>
            );
          })}
        </ul>
        <span role="status" className="sr-only">
          {busy ? t("updating") : ""}
        </span>
      </section>

      <Summary cart={data} stale={busy} blocked={status === "error"} note={note} />

      <Dialog open={confirm !== null} onOpenChange={(open) => !open && setConfirm(null)}>
        <DialogContent className="max-md:start-0 max-md:top-auto max-md:bottom-0 max-md:max-w-none max-md:translate-x-0 max-md:translate-y-0 max-md:rounded-b-none max-md:pb-[calc(20px+env(safe-area-inset-bottom))] max-md:rtl:translate-x-0">
          <DialogHeader>
            <DialogTitle>{t("confirm.title")}</DialogTitle>
            <DialogDescription>
              {t("confirm.description", { name: confirm?.name ?? "" })}
            </DialogDescription>
          </DialogHeader>
          {/* الآمن أولاً (بالبداية)، والإزالة تانياً — DESIGN.md §6 */}
          <DialogFooter className="flex-row gap-2 sm:justify-stretch">
            <Button variant="neutral" size="lg" className="flex-1" onClick={() => setConfirm(null)}>
              {t("confirm.keep")}
            </Button>
            <Button
              variant="destructive"
              size="lg"
              className="flex-1"
              onClick={() => confirm && removeLine(confirm.variantId)}
            >
              {t("confirm.remove")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function FreeShipping({ cart }: { cart: PricedCart }) {
  const t = useTranslations("cart.freeShipping");
  const { shipping } = cart;
  if (shipping.progressPercent === null) return null;

  return (
    <div className="flex flex-col gap-2 rounded-lg bg-accent p-3 text-sm leading-relaxed">
      {shipping.free ? (
        <p className="flex items-center gap-2 font-bold">
          <CheckIcon className="size-[18px] text-primary" strokeWidth={2.2} aria-hidden="true" />
          {t("reached")}
        </p>
      ) : (
        <p>
          {t.rich("remaining", {
            amount: () => (
              <strong>
                <Money
                  tryAmount={shipping.remainingTry ?? 0}
                  usdCents={shipping.remainingUsdCents ?? 0}
                />
              </strong>
            ),
          })}
        </p>
      )}
      <div
        role="progressbar"
        aria-label={t("progress")}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={shipping.progressPercent}
        className="h-2 overflow-hidden rounded-full bg-background"
      >
        <div
          className="h-full rounded-full bg-primary transition-[width] duration-300 ease-in-out"
          style={{ width: `${shipping.progressPercent}%` }}
        />
      </div>
    </div>
  );
}

function CartLine({
  line,
  quantity,
  stale,
  onDecrease,
  onIncrease,
  onRemove,
}: {
  line: PricedCartLine;
  quantity: number;
  stale: boolean;
  onDecrease: () => void;
  onIncrease: () => void;
  onRemove: () => void;
}) {
  const t = useTranslations("cart.line");
  const href = { pathname: "/products/[slug]", params: { slug: line.slug } } as const;
  const atMax = quantity >= line.maxQuantity;

  return (
    <article className="flex gap-3">
      <Link
        href={href}
        tabIndex={-1}
        aria-hidden="true"
        className="relative flex size-[72px] shrink-0 items-center justify-center overflow-hidden rounded-lg bg-surface"
      >
        {line.image ? (
          <StoreImage
            src={line.image.url}
            alt=""
            fill
            sizes="72px"
            className="object-contain p-1"
          />
        ) : (
          <PackageIcon className="size-8 text-muted-foreground" strokeWidth={1.2} />
        )}
      </Link>

      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex justify-between gap-2">
          <Link
            href={href}
            className="text-sm leading-relaxed text-foreground-soft hover:text-link-hover"
          >
            {line.name}
          </Link>
          <span className={cn("text-base font-bold transition-opacity", stale && "opacity-60")}>
            <Money tryAmount={line.lineTotalTry} usdCents={line.lineUsdCents} />
          </span>
        </div>
        <p className="text-xs text-muted-foreground">
          {line.label && (
            <>
              {line.label}
              <span aria-hidden="true"> · </span>
            </>
          )}
          {t.rich("unitPrice", {
            price: () => <Money tryAmount={line.unitPriceTry} usdCents={line.unitPriceUsdCents} />,
          })}
        </p>
        <div className="flex items-center justify-between">
          <div
            role="group"
            aria-label={t("quantity", { name: fullName(line) })}
            className="flex h-12 w-[132px] items-center justify-between rounded-full border border-input px-px"
          >
            <StepButton label={t("decrease")} onClick={onDecrease}>
              <MinusIcon aria-hidden="true" />
            </StepButton>
            <span aria-live="polite" className="text-base font-bold tabular-nums">
              {quantity}
            </span>
            <StepButton label={t("increase")} disabled={atMax} onClick={onIncrease}>
              <PlusIcon aria-hidden="true" />
            </StepButton>
          </div>
          <button
            type="button"
            aria-label={t("remove", { name: fullName(line) })}
            onClick={onRemove}
            className="flex size-11 cursor-pointer items-center justify-center rounded-full text-foreground-soft hover:bg-muted"
          >
            <Trash2Icon className="size-5" strokeWidth={1.8} aria-hidden="true" />
          </button>
        </div>
        {atMax && (
          <p className="text-xs text-warning-foreground">
            {line.maxQuantity < CART_MAX_QUANTITY ? t("maxStock") : t("maxLine")}
          </p>
        )}
      </div>
    </article>
  );
}

function StepButton({
  label,
  disabled = false,
  onClick,
  children,
}: {
  label: string;
  disabled?: boolean;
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

function Summary({
  cart,
  stale,
  blocked,
  note,
}: {
  cart: PricedCart | null;
  stale: boolean;
  /** التسعير فشل ← ما منكمّل بأسعار قديمة */
  blocked: boolean;
  note: string | null;
}) {
  const t = useTranslations("cart.summary");
  const shipping = cart?.shipping;

  return (
    <aside
      aria-labelledby="summary-title"
      className="flex flex-col gap-2 text-sm lg:sticky lg:top-20 lg:rounded-lg lg:border lg:border-border lg:p-4"
    >
      <h2 id="summary-title" className="sr-only lg:not-sr-only lg:text-lg lg:font-bold">
        {t("title")}
      </h2>
      <dl className={cn("flex flex-col gap-2 transition-opacity", stale && "opacity-60")}>
        <div className="flex justify-between gap-3">
          <dt className="text-muted-foreground">{t("subtotal")}</dt>
          <dd>
            {cart ? (
              <Money tryAmount={cart.subtotalTry} usdCents={cart.subtotalUsdCents} />
            ) : (
              <Skeleton className="h-5 w-20" />
            )}
          </dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="shrink-0 text-muted-foreground">{t("shipping")}</dt>
          <dd className="text-end">
            {!shipping ? (
              <Skeleton className="h-5 w-16" />
            ) : shipping.feeTry === 0 ? (
              <span className="font-bold text-primary">{t("shippingFree")}</span>
            ) : shipping.feeTry !== null ? (
              <Money tryAmount={shipping.feeTry} usdCents={shipping.feeUsdCents ?? 0} />
            ) : (
              <span className="text-muted-foreground">{t("shippingAtCheckout")}</span>
            )}
          </dd>
        </div>
      </dl>

      <BuyBar className="lg:mt-2 lg:border-t lg:border-border lg:pt-3">
        <div className={cn("flex items-baseline justify-between gap-3", stale && "opacity-60")}>
          <span className="text-base font-bold">{t("total")}</span>
          {cart ? (
            <span className="flex flex-wrap items-baseline justify-end gap-x-1.5">
              <CurrencyOnly currency="TRY">
                <span dir="ltr" className="text-xl font-bold whitespace-nowrap">
                  {formatTry(cart.totalTry)}
                </span>{" "}
                <span dir="ltr" className="text-xs whitespace-nowrap text-muted-foreground">
                  ≈ {formatUsdCents(cart.totalUsdCents)}
                </span>
              </CurrencyOnly>
              <CurrencyOnly currency="USD">
                <span dir="ltr" className="text-xl font-bold whitespace-nowrap">
                  {formatUsdCents(cart.totalUsdCents)}
                </span>{" "}
                <span dir="ltr" className="text-xs whitespace-nowrap text-muted-foreground">
                  ≈ {formatTry(cart.totalTry)}
                </span>
              </CurrencyOnly>
            </span>
          ) : (
            <Skeleton className="h-7 w-24" />
          )}
        </div>
        {cart && !blocked ? (
          <Link
            href="/checkout"
            className={cn(buttonVariants({ variant: "buy", size: "lg" }), "w-full")}
          >
            {t("checkout")}
          </Link>
        ) : (
          <Button variant="buy" size="lg" className="w-full" disabled>
            {t("checkout")}
          </Button>
        )}
        {note && (
          <p className="text-center text-xs leading-relaxed text-muted-foreground">{note}</p>
        )}
      </BuyBar>
    </aside>
  );
}

function LineSkeleton() {
  return (
    <div className="flex gap-3">
      <Skeleton className="size-[72px] shrink-0 rounded-lg" />
      <div className="flex flex-1 flex-col gap-2">
        <Skeleton className="h-5 w-3/4" />
        <Skeleton className="h-4 w-1/2" />
        <Skeleton className="h-12 w-[132px] rounded-full" />
      </div>
    </div>
  );
}

/** قبل قراءة السلة من localStorage — بنفس مقاس البنود حتى ما تقفز الصفحة */
function CartSkeleton({ label }: { label: string }) {
  return (
    <div role="status" aria-label={label} className="flex flex-col gap-3">
      <LineSkeleton />
      <LineSkeleton />
    </div>
  );
}
