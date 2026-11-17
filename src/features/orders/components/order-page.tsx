import type { ReactNode } from "react";
import {
  CheckIcon,
  CircleXIcon,
  FileImageIcon,
  FileTextIcon,
  PackageXIcon,
  TruckIcon,
} from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Banner } from "@/components/states/banner";
import { buttonVariants } from "@/components/ui/button";
import { clientEnv } from "@/config/env";
import { formatOrderNumber, type OrderStep } from "@/features/orders/order-view";
import type { OrderPageBankAccount, OrderPageData } from "@/features/orders/server/order-page";
import { Link } from "@/i18n/navigation";
import { cn } from "@/utils/cn";
import { formatDateTime, formatIban, formatTry } from "@/utils/format";
import { buildOrderWhatsAppMessage, waLink } from "@/utils/whatsapp";
import { CopyButton } from "./copy-button";
import { ReaddToCart } from "./readd-to-cart";
import { ReceiptUpload } from "./receipt-upload";
import { ReservationNotice } from "./reservation-notice";

const bold = (chunks: ReactNode) => (
  <strong dir="ltr" className="whitespace-nowrap">
    {chunks}
  </strong>
);

const CARD = "flex flex-col gap-2.5 rounded-lg border border-input bg-card p-3";

/**
 * `/order/[token]` — S-Order + OrderStates: التأكيد، تعليمات الدفع، رفع الإشعار، وأربع حالات
 * (قيد المراجعة، مرفوض، انتهت المهلة، تم الشحن). بدون تسجيل دخول: التوكن بالرابط هو الصلاحية.
 * المبالغ بالليرة بس: الطلب تجمّد بالليرة وهي اللي بتنحوّل (مش عرض كتالوج).
 */
export async function OrderPage({
  order,
  token,
  orderUrl,
}: {
  order: OrderPageData;
  token: string;
  /** الرابط الكامل للصفحة (للنسخ ورسالة الواتساب) */
  orderUrl: string;
}) {
  const t = await getTranslations("order");
  const number = formatOrderNumber(order.orderNumber);
  const total = formatTry(order.totalTry);
  const awaiting = order.status === "awaiting_payment";
  const cancelled = order.status === "cancelled";
  const bank = order.paymentMethod === "bank_transfer";
  const receipt = order.latestReceipt;
  const due = order.paymentDueAt?.toISOString() ?? null;
  const contactUrl = order.storeWhatsapp
    ? waLink(order.storeWhatsapp, t("whatsapp.message", { number, url: orderUrl }))
    : null;
  const copyMessages = { failedMessage: t("copied.failed") };
  const readdItems = order.items.flatMap((i) =>
    i.variantId === null ? [] : [{ variantId: i.variantId, quantity: i.quantity }],
  );

  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-4 px-3 pt-4 pb-7 md:px-4">
      {/* التأكيد + رقم الطلب + نسخ الرابط */}
      <header
        className={cn(
          "flex flex-col gap-1.5 rounded-lg p-4",
          cancelled || order.status === "returned" ? "border border-border bg-card" : "bg-accent",
        )}
      >
        <div className="flex items-center gap-2">
          <span
            className={cn(
              "flex size-7 shrink-0 items-center justify-center rounded-full text-white",
              cancelled ? "bg-muted-foreground" : "bg-primary",
            )}
          >
            {cancelled ? (
              <CircleXIcon className="size-4" strokeWidth={2.4} aria-hidden="true" />
            ) : order.status === "shipped" ? (
              <TruckIcon className="size-4" strokeWidth={2.2} aria-hidden="true" />
            ) : (
              <CheckIcon className="size-4" strokeWidth={3} aria-hidden="true" />
            )}
          </span>
          <h1 className="text-xl leading-snug font-bold">{t(`heading.${order.status}`)}</h1>
        </div>
        <p className="leading-relaxed">
          {cancelled ? (
            <>
              {t.rich("numberLine", { number, b: bold })}{" "}
              <span className="ms-1 rounded-sm bg-muted px-2 py-0.5 text-xs font-bold">
                {t("cancelledBadge")}
              </span>
            </>
          ) : (
            t.rich("summaryLine", { number, total, b: bold })
          )}
        </p>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-caption text-foreground-soft">{t("saveLink")}</span>
          <CopyButton
            value={orderUrl}
            label={t("copyLink")}
            copiedMessage={t("copied.link")}
            {...copyMessages}
          >
            {t("copyLink")}
          </CopyButton>
        </div>
      </header>

      {/* تم الشحن: شركة الشحن ورقم التتبع ("طلبك بالطريق إليك" هو عنوان الصفحة فوق) */}
      {order.shipment && (order.status === "shipped" || order.status === "delivered") && (
        <>
          <section aria-labelledby="order-shipment" className={CARD}>
            <h2 id="order-shipment" className="sr-only">
              {t("shipment.title")}
            </h2>
            <Row label={t("shipment.carrier")}>{order.shipment.carrierName}</Row>
            <Row label={t("shipment.tracking")}>
              <span className="flex items-center gap-1">
                <strong dir="ltr" className="break-all">
                  {order.shipment.trackingNumber}
                </strong>
                <CopyButton
                  value={order.shipment.trackingNumber}
                  label={t("shipment.copyTracking")}
                  copiedMessage={t("copied.tracking")}
                  {...copyMessages}
                />
              </span>
            </Row>
            {order.shipment.trackingUrl && (
              <>
                <a
                  href={order.shipment.trackingUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={buttonVariants()}
                >
                  {t("shipment.trackOnSite")}
                </a>
                {!order.shipment.trackingUrl.includes(order.shipment.trackingNumber) && (
                  <p className="text-caption text-muted-foreground">{t("shipment.pasteHint")}</p>
                )}
              </>
            )}
          </section>
        </>
      )}

      {/* الحجز والإشعار */}
      {awaiting && bank && order.paymentStatus === "submitted" && (
        <Banner tone="info">{t("reservation.underReview")}</Banner>
      )}
      {awaiting && bank && order.paymentStatus === "rejected" && (
        <>
          <Banner tone="error">
            <span className="flex flex-col gap-1">
              <strong>{t("rejected.title")}</strong>
              {receipt?.rejectionReason && (
                <span dir="auto">{t("rejected.reason", { reason: receipt.rejectionReason })}</span>
              )}
            </span>
          </Banner>
          {due ? (
            <ReservationNotice due={due} method="bank_transfer" kind="rejected" />
          ) : (
            <Banner tone="warning">{t("reservation.rejectedNoDeadline")}</Banner>
          )}
        </>
      )}
      {awaiting && due && order.paymentStatus === "pending" && order.paymentMethod !== "cod" && (
        <ReservationNotice due={due} method={order.paymentMethod} kind="hold" />
      )}

      {/* انتهت المهلة / ملغى / مرتجع */}
      {cancelled && (
        <section className="flex flex-col items-center gap-2.5 px-3 py-6 text-center">
          <span className="flex size-22 items-center justify-center rounded-full bg-muted text-muted-foreground">
            <PackageXIcon className="size-10" strokeWidth={1.5} aria-hidden="true" />
          </span>
          <h2 className="text-xl leading-snug font-bold">
            {order.expired ? t("expired.title") : t("heading.cancelled")}
          </h2>
          <p className="leading-relaxed text-muted-foreground">
            {order.expired ? t("expired.text") : t("cancelled.text")}
          </p>
        </section>
      )}
      {cancelled && readdItems.length > 0 && (
        <div className="flex flex-col gap-2">
          <ReaddToCart items={readdItems} />
          <p className="text-caption text-muted-foreground">{t("expired.readdHint")}</p>
        </div>
      )}
      {order.status === "returned" && <Banner tone="info">{t("returned.text")}</Banner>}

      {/* مراحل الطلب */}
      {order.steps.length > 0 && <Timeline steps={order.steps} label={t("timeline")} />}

      {/* بيانات الحوالة + رفع الإشعار */}
      {awaiting && bank && (
        <section aria-labelledby="order-bank" className={CARD}>
          <h2 id="order-bank" className="text-lg font-bold">
            {t("bank.title")}
          </h2>
          {order.bankAccounts.length === 0 ? (
            <Banner tone="warning">{t("bank.none")}</Banner>
          ) : (
            order.bankAccounts.map((account) => <BankAccount key={account.id} account={account} />)
          )}
          <Row label={t("bank.amount")}>
            <strong dir="ltr" className="whitespace-nowrap">
              {total}
            </strong>
          </Row>
          <p className="text-caption text-muted-foreground">
            {t.rich("bank.note", { number, b: bold })}
          </p>

          {order.paymentStatus === "submitted" && receipt ? (
            <div className="flex items-center gap-3 rounded-lg border border-input p-3">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-surface text-muted-foreground">
                {receipt.mimeType === "application/pdf" ? (
                  <FileTextIcon aria-hidden="true" />
                ) : (
                  <FileImageIcon aria-hidden="true" />
                )}
              </span>
              <span className="flex flex-col">
                <span>{t("receipt.file")}</span>
                <span className="text-caption text-muted-foreground">
                  {t(receipt.mimeType === "application/pdf" ? "receipt.pdf" : "receipt.image", {
                    size: (receipt.sizeBytes / 1_048_576).toFixed(1),
                  })}
                </span>
              </span>
            </div>
          ) : (
            <ReceiptUpload
              trackingToken={token}
              turnstileSiteKey={clientEnv.NEXT_PUBLIC_TURNSTILE_SITE_KEY}
              again={order.paymentStatus === "rejected"}
            />
          )}
          {(order.paymentStatus === "rejected" || order.bankAccounts.length === 0) &&
            contactUrl && (
              <ExternalButton href={contactUrl}>{t("whatsapp.contact")}</ExternalButton>
            )}
        </section>
      )}

      {/* إتمام عبر واتساب */}
      {awaiting && order.paymentMethod === "whatsapp" && order.storeWhatsapp && (
        <section aria-labelledby="order-wa" className={CARD}>
          <h2 id="order-wa" className="text-lg font-bold">
            {t("whatsapp.title")}
          </h2>
          <p className="leading-relaxed text-foreground-soft">{t("whatsapp.text")}</p>
          <ExternalButton
            primary
            href={waLink(
              order.storeWhatsapp,
              buildOrderWhatsAppMessage({
                orderNumber: order.orderNumber,
                items: order.items,
                totalTry: order.totalTry,
                trackingUrl: orderUrl,
              }),
            )}
          >
            {t("whatsapp.open")}
          </ExternalButton>
        </section>
      )}

      <OrderItems order={order} />

      <Link href="/" className={buttonVariants({ variant: "neutral" })}>
        {t("continue")}
      </Link>
    </main>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="shrink-0 text-muted-foreground">{label}</span>
      <span className="min-w-0 text-end">{children}</span>
    </div>
  );
}

function ExternalButton({
  href,
  primary = false,
  children,
}: {
  href: string;
  primary?: boolean;
  children: ReactNode;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={buttonVariants({ variant: primary ? "default" : "outline" })}
    >
      {children}
    </a>
  );
}

async function BankAccount({ account }: { account: OrderPageBankAccount }) {
  const t = await getTranslations("order");
  const copy = { failedMessage: t("copied.failed") };
  return (
    <div className="flex flex-col gap-1.5 border-b border-border pb-2.5 last-of-type:border-0">
      <Row label={t("bank.bankName")}>
        <span dir="auto">{account.bankName}</span>
      </Row>
      <Row label={t("bank.holder")}>
        <span dir="auto">{account.accountHolder}</span>
      </Row>
      {account.iban && (
        // سطر كامل: الـ IBAN (32 حرف مع الفراغات) ما بيساع جنب العنوان على 375px
        <div className="flex flex-col">
          <span className="text-muted-foreground">{t("bank.iban")}</span>
          <span className="flex items-center justify-between gap-1">
            <span dir="ltr" className="font-bold tracking-wide whitespace-nowrap">
              {formatIban(account.iban)}
            </span>
            <CopyButton
              value={account.iban.replace(/\s+/g, "")}
              label={t("bank.copyIban")}
              copiedMessage={t("copied.iban")}
              {...copy}
            />
          </span>
        </div>
      )}
      {account.accountNumber && (
        <Row label={t("bank.accountNumber")}>
          <span className="flex items-center gap-1">
            <span dir="ltr">{account.accountNumber}</span>
            <CopyButton
              value={account.accountNumber}
              label={t("bank.copyAccountNumber")}
              copiedMessage={t("copied.accountNumber")}
              {...copy}
            />
          </span>
        </Row>
      )}
      {account.instructions && (
        <p dir="auto" className="text-caption text-muted-foreground">
          {account.instructions}
        </p>
      )}
    </div>
  );
}

async function Timeline({ steps, label }: { steps: OrderStep[]; label: string }) {
  const t = await getTranslations("order.steps");
  return (
    <ol aria-label={label} className="flex flex-col">
      {steps.map((step, i) => {
        const last = i === steps.length - 1;
        const sub = step.at
          ? formatDateTime(step.at)
          : step.key === "paymentReview" && step.state === "now"
            ? t("paymentReview.subNow")
            : t(`${step.key}.sub`);
        return (
          <li
            key={step.key}
            aria-current={step.state === "now" ? "step" : undefined}
            className={cn("flex gap-3", last ? "min-h-11" : "min-h-13")}
          >
            <span className="flex shrink-0 flex-col items-center">
              <span
                className={cn(
                  "size-5 rounded-full border-2",
                  step.state === "todo" ? "border-faint" : "border-primary",
                  step.state === "done" ? "bg-primary" : "bg-background",
                  step.state === "now" && "motion-safe:animate-pulse",
                )}
              />
              {!last && (
                <span
                  className={cn("w-0.5 flex-1", step.state === "done" ? "bg-primary" : "bg-input")}
                />
              )}
            </span>
            <span className={cn("flex flex-col", !last && "pb-3")}>
              <span
                className={cn(
                  "text-[15px]",
                  step.state === "now" && "font-bold",
                  step.state === "todo" && "text-muted-foreground",
                )}
              >
                {t(`${step.key}.label`)}
              </span>
              {sub && <span className="text-caption text-muted-foreground">{sub}</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

async function OrderItems({ order }: { order: OrderPageData }) {
  const t = await getTranslations("order.items");
  const money = (amount: number) => (
    <span dir="ltr" className="whitespace-nowrap">
      {formatTry(amount)}
    </span>
  );
  return (
    <section aria-labelledby="order-items" className={CARD}>
      <h2 id="order-items" className="text-lg font-bold">
        {t("title")}
      </h2>
      <ul className="flex flex-col gap-2">
        {order.items.map((item, i) => (
          <li key={i} className="flex justify-between gap-2">
            <span className="min-w-0">
              {item.name}
              {item.label && ` (${item.label})`}{" "}
              <span className="text-muted-foreground">
                {t("quantity", { quantity: item.quantity })}
              </span>
            </span>
            <span className="text-muted-foreground">{money(item.lineTotalTry)}</span>
          </li>
        ))}
      </ul>
      <div className="flex flex-col gap-1 border-t border-border pt-2.5">
        <Row label={t("subtotal")}>{money(order.subtotalTry)}</Row>
        <Row label={t("shipping")}>
          {order.shippingTry === 0 ? t("free") : money(order.shippingTry)}
        </Row>
        {order.discountTry > 0 && <Row label={t("discount")}>{money(-order.discountTry)}</Row>}
        <Row label={t("total")}>
          <strong>{money(order.totalTry)}</strong>
        </Row>
      </div>
    </section>
  );
}
