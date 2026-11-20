import type { ReactNode } from "react";
import { getTranslations } from "next-intl/server";
import { ChevronRightIcon, PackageIcon } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { SignOutButton } from "@/features/auth/components/sign-out-button";
import type { SignedInUser } from "@/features/auth/server/guard";
import type { CheckoutProvince } from "@/features/checkout/server/checkout-page";
import { formatOrderNumber } from "@/features/orders/order-view";
import { Link } from "@/i18n/navigation";
import { cn } from "@/utils/cn";
import { formatDate, formatTry } from "@/utils/format";
import type { AccountOrder, SavedAddress } from "../server/account";
import { AddressBook } from "./address-book";

const STATUS_TONE: Record<AccountOrder["status"], string> = {
  awaiting_payment: "bg-warning text-warning-foreground",
  new: "bg-accent text-primary",
  processing: "bg-accent text-primary",
  shipped: "bg-accent text-primary",
  delivered: "bg-accent text-primary",
  cancelled: "bg-muted text-foreground-soft",
  returned: "bg-muted text-foreground-soft",
};

const bold = (chunks: ReactNode) => (
  <strong dir="ltr" className="whitespace-nowrap">
    {chunks}
  </strong>
);

/** /account — الترحيب والخروج، «طلباتي» (طلبات الحساب بس)، و«عناويني» */
export async function AccountPage({
  user,
  orders,
  addresses,
  provinces,
}: {
  user: SignedInUser;
  orders: AccountOrder[];
  addresses: SavedAddress[];
  provinces: CheckoutProvince[];
}) {
  const t = await getTranslations("account");
  const tStatus = await getTranslations("track.status");

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-3 pt-4 pb-8 md:px-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-col">
          <h1 className="text-title leading-snug font-bold" dir="auto">
            {t("hello", { name: user.name })}
          </h1>
          <p dir="ltr" className="self-start truncate text-sm text-muted-foreground">
            {user.email}
          </p>
        </div>
        <SignOutButton />
      </div>

      <section aria-labelledby="orders-title" className="flex flex-col gap-3">
        <h2 id="orders-title" className="text-lg leading-snug font-bold">
          {t("orders.title")}
        </h2>
        {orders.length === 0 ? (
          <div className="flex flex-col items-start gap-3 rounded-lg border border-dashed border-input p-4">
            <p className="flex items-start gap-2 leading-relaxed text-foreground-soft">
              <PackageIcon className="mt-1 size-5 shrink-0" strokeWidth={1.8} aria-hidden="true" />
              {t("orders.empty")}
            </p>
            <Link href="/products" className={buttonVariants({ size: "default" })}>
              {t("orders.browse")}
            </Link>
          </div>
        ) : (
          <ul className="flex flex-col gap-2">
            {orders.map((o) => (
              <li key={o.trackingToken}>
                <Link
                  href={{ pathname: "/order/[token]", params: { token: o.trackingToken } }}
                  aria-label={`${formatOrderNumber(o.orderNumber)} — ${t("orders.open")}`}
                  className="flex items-center gap-3 rounded-lg border border-input bg-card p-3 transition-colors hover:bg-muted"
                >
                  <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                      <span>
                        {t.rich("orders.number", {
                          number: formatOrderNumber(o.orderNumber),
                          b: bold,
                        })}
                      </span>
                      <strong dir="ltr" className="whitespace-nowrap">
                        {formatTry(o.totalTry)}
                      </strong>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                      <span
                        className={cn(
                          "rounded-sm px-2 py-0.5 text-caption font-bold",
                          STATUS_TONE[o.status],
                        )}
                      >
                        {tStatus(o.status)}
                      </span>
                      <span dir="ltr">{formatDate(o.createdAt)}</span>
                      <span>{t("orders.items", { count: o.itemCount })}</span>
                    </div>
                  </div>
                  {/* سهم "التالي" اتجاهي ← بينعكس */}
                  <ChevronRightIcon
                    className="size-5 shrink-0 text-muted-foreground rtl:-scale-x-100"
                    aria-hidden="true"
                  />
                </Link>
              </li>
            ))}
          </ul>
        )}
        <p className="text-sm text-muted-foreground">
          {t("orders.guestNote")}{" "}
          <Link href="/track" className="font-bold text-link underline underline-offset-4">
            {t("orders.track")}
          </Link>
        </p>
      </section>

      <AddressBook addresses={addresses} provinces={provinces} />
    </main>
  );
}
