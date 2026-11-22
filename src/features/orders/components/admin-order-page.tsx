import { getLocale, getTranslations } from "next-intl/server";
import { MessageCircleIcon, PhoneIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { clientEnv } from "@/config/env";
import { addressLines } from "@/features/account/address";
import type {
  AdminOrderDetail,
  AdminOrderHistoryEntry,
} from "@/features/orders/server/admin-orders";
import { getPathname } from "@/i18n/navigation";
import { cn } from "@/utils/cn";
import { formatDateTime, formatPhone, formatTry, formatUsdCents } from "@/utils/format";
import { waLink } from "@/utils/whatsapp";
import { AdminOrderActions } from "./admin-order-actions";
import { formatLeft } from "./admin-format";

type T = (key: string, values?: Record<string, string | number>) => string;

/**
 * صفحة الطلب باللوحة (canvas `A-Order` الدرج / `M-Order`): الزبون، المنتجات بسعر الصرف المثبّت،
 * الإجراء التالي حسب الحالة (`AdminOrderActions`)، وسجل الحالة بأسماء الأدمن.
 */
export async function AdminOrderPage({ order, now }: { order: AdminOrderDetail; now: Date }) {
  const t = await getTranslations("admin.order");
  const tr = (await getTranslations()) as unknown as T;
  const locale = await getLocale();

  const orderUrl =
    clientEnv.NEXT_PUBLIC_SITE_URL +
    getPathname({
      href: { pathname: "/order/[token]", params: { token: order.trackingToken } },
      locale,
    });
  const deadline = order.paymentDueAt ? formatDateTime(order.paymentDueAt) : null;
  const remindUrl = waLink(
    order.customerPhone,
    t("remind.message", {
      name: order.customerName,
      number: order.orderNumber,
      total: formatTry(order.totalTry),
      deadline: deadline ? t("remind.deadline", { deadline }) : "",
      url: orderUrl,
    }),
  );
  // المحادثة بتفتح برسالة فيها رقم الطلب ورابطه — الزبون بيعرف عن شو الحكي
  const contactUrl = waLink(
    order.customerPhone,
    t("customer.whatsappMessage", {
      name: order.customerName,
      number: order.orderNumber,
      url: orderUrl,
    }),
  );
  const [line1, line2] = addressLines({
    ...order.address,
    apartmentNo: order.address.apartmentNo ?? null,
    provinceLabel: order.address.provinceName,
  });
  const method = tr(`admin.payment.${order.paymentMethod}`);
  const pendingReceipt =
    order.status === "awaiting_payment" && order.paymentStatus === "submitted"
      ? (order.receipts.find((r) => r.review === "pending") ?? null)
      : null;
  // «مدّد 24 ساعة» بيزيد على المهلة الحالية (مش الآن + 24 — كانت تقصّر مهلة أطول)
  const extendHours =
    order.status === "awaiting_payment" &&
    order.paymentStatus !== "submitted" &&
    order.paymentDueAt !== null
      ? Math.min(
          720,
          Math.ceil(Math.max(0, order.paymentDueAt.getTime() - now.getTime()) / 3_600_000) + 24,
        )
      : null;
  const reservation =
    order.status !== "awaiting_payment"
      ? null
      : order.paymentStatus === "submitted"
        ? { tone: "info" as const, text: t("reservation.paused") }
        : !order.paymentDueAt
          ? { tone: "info" as const, text: t("reservation.none") }
          : (() => {
              const left = formatLeft(tr, order.paymentDueAt, now);
              return left
                ? {
                    tone: "warning" as const,
                    text: t("reservation.ends", { deadline: deadline!, left }),
                  }
                : { tone: "error" as const, text: t("reservation.overdue") };
            })();

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-3 p-3 max-md:pb-24 md:gap-4 md:px-6 md:py-4 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] lg:items-start">
      {/* العمود الرئيسي */}
      <div className="flex min-w-0 flex-col gap-3 md:gap-4">
        <Card>
          <div className="flex min-w-0 flex-col">
            <h2 className="sr-only">{t("customer.title")}</h2>
            <span className="truncate text-base font-bold" dir="auto">
              {order.customerName}
            </span>
            <span dir="ltr" className="self-start text-muted-foreground">
              {formatPhone(order.customerPhone)}
            </span>
            {order.customerEmail && (
              <span dir="ltr" className="self-start text-[13px] text-muted-foreground">
                {order.customerEmail}
              </span>
            )}
          </div>
          {/* تواصل: أزرار بنص (مش أيقونات لحالها) — واتساب أولاً لأنه القناة الأساسية مع الزبائن */}
          <div className="flex gap-2">
            <Button asChild variant="outline" className="flex-1 md:flex-none">
              <a href={contactUrl} target="_blank" rel="noopener noreferrer">
                <MessageCircleIcon strokeWidth={1.8} aria-hidden="true" />
                {t("customer.whatsapp")}
              </a>
            </Button>
            <Button asChild variant="outline" className="flex-1 md:flex-none">
              <a href={`tel:${order.customerPhone}`}>
                <PhoneIcon strokeWidth={1.8} aria-hidden="true" />
                {t("customer.call")}
              </a>
            </Button>
          </div>
          <div className="flex flex-col text-foreground-soft">
            <span dir="auto">{line1}</span>
            <span dir="auto">{line2}</span>
            {order.address.directions && <span dir="auto">{order.address.directions}</span>}
          </div>
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-[13px] text-muted-foreground">
            <span>{t("customer.payment", { method })}</span>
            <span>·</span>
            <span>{tr(`admin.paymentStatus.${order.paymentStatus}`)}</span>
            <span>·</span>
            <span>{order.isGuest ? t("customer.guest") : t("customer.account")}</span>
          </div>
          {order.customerNote && (
            <p className="rounded-lg bg-surface px-3 py-2 leading-relaxed" dir="auto">
              {t("customer.note", { note: order.customerNote })}
            </p>
          )}
        </Card>

        <Card>
          <h2 className="text-[15px] font-bold">{t("items.title")}</h2>
          <ul className="flex flex-col gap-1.5">
            {order.items.map((item) => (
              <li key={item.id} className="flex justify-between gap-3">
                <span className="flex min-w-0 flex-col">
                  <span>
                    {t("items.line", {
                      name: item.label ? `${item.name}، ${item.label}` : item.name,
                      quantity: item.quantity,
                    })}
                  </span>
                  {item.sku && (
                    <span dir="ltr" className="self-start text-xs text-muted-foreground">
                      {item.sku}
                    </span>
                  )}
                </span>
                <span className="whitespace-nowrap">{formatTry(item.lineTotalTry)}</span>
              </li>
            ))}
          </ul>
          <dl className="flex flex-col gap-1 border-t border-admin-canvas pt-2 text-foreground-soft">
            <Row label={t("items.subtotal")} value={formatTry(order.subtotalTry)} />
            <Row
              label={t("items.shipping")}
              value={
                order.shippingTry === 0 ? t("items.shippingFree") : formatTry(order.shippingTry)
              }
            />
            {order.discountTry > 0 && (
              <Row label={t("items.discount")} value={`−${formatTry(order.discountTry)}`} />
            )}
            <Row
              label={t("items.totalWith", { method })}
              value={formatTry(order.totalTry)}
              className="text-base font-bold text-foreground"
            />
          </dl>
          <p className="text-[13px] text-muted-foreground">
            {t.rich("items.rate", {
              rate: Number(order.exchangeRate).toString(),
              ltr: (chunks) => <span dir="ltr">{chunks}</span>,
            })}
            {" · "}
            {t.rich("items.usd", {
              usd: formatUsdCents(order.totalUsdCents),
              ltr: (chunks) => <span dir="ltr">{chunks}</span>,
            })}
          </p>
        </Card>

        {order.carrierName && order.trackingNumber && (
          <Card>
            <h2 className="text-[15px] font-bold">
              {t("ship.shippedWith", { carrier: order.carrierName })}
            </h2>
            <p>
              {t("ship.trackingNumber")}:{" "}
              <span dir="ltr" className="font-bold">
                {order.trackingNumber}
              </span>
            </p>
          </Card>
        )}

        {order.cancelReason && order.status === "cancelled" && (
          <p className="rounded-lg bg-disabled px-3 py-2 leading-relaxed" dir="auto">
            {t("cancel.reason", { reason: order.cancelReason })}
          </p>
        )}
      </div>

      {/* الإجراءات والسجل */}
      <div className="flex min-w-0 flex-col gap-3 md:gap-4">
        <AdminOrderActions
          order={{
            id: order.id,
            orderNumber: order.orderNumber,
            status: order.status,
            paymentMethod: order.paymentMethod,
            totalLabel: formatTry(order.totalTry),
          }}
          pendingReceipt={
            pendingReceipt && {
              id: pendingReceipt.id,
              url: pendingReceipt.url,
              isPdf: pendingReceipt.mimeType === "application/pdf",
            }
          }
          reservation={reservation}
          extendHours={extendHours}
          remindUrl={
            order.status === "awaiting_payment" && order.paymentStatus !== "submitted"
              ? remindUrl
              : null
          }
        />

        {order.receipts.some((r) => r.review !== "pending") && (
          <Card>
            <h2 className="text-[15px] font-bold">{t("receipt.history")}</h2>
            <ul className="flex flex-col gap-1.5 text-[13px]">
              {order.receipts
                .filter((r) => r.review !== "pending")
                .map((r) => (
                  <li key={r.id} className="flex flex-col">
                    <span dir="auto">
                      {r.review === "approved"
                        ? t("receipt.historyApproved", { by: r.reviewerName ?? "—" })
                        : t("receipt.historyRejected", {
                            by: r.reviewerName ?? "—",
                            reason: r.rejectionReason ?? "",
                          })}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {formatDateTime(r.uploadedAt)}
                    </span>
                  </li>
                ))}
            </ul>
          </Card>
        )}

        <Card>
          <h2 className="text-[15px] font-bold">{t("history.title")}</h2>
          <ol className="flex flex-col gap-2.5">
            {order.history.map((h) => (
              <HistoryItem key={h.id} entry={h} t={tr} />
            ))}
          </ol>
        </Card>
      </div>
    </div>
  );
}

function Card({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <section
      className={cn(
        "flex flex-col gap-2.5 rounded-xl border border-border bg-card p-3.5 md:p-5",
        className,
      )}
    >
      {children}
    </section>
  );
}

function Row({ label, value, className }: { label: string; value: string; className?: string }) {
  return (
    <div className={cn("flex justify-between gap-3", className)}>
      <dt>{label}</dt>
      <dd className="whitespace-nowrap">{value}</dd>
    </div>
  );
}

/** حالة خام ← اسمها باللوحة (awaiting_payment ← «بانتظار الدفع») */
function statusName(t: T, status: AdminOrderHistoryEntry["toStatus"]) {
  return t(`admin.status.${status === "awaiting_payment" ? "awaiting" : status}`);
}

function HistoryItem({ entry, t }: { entry: AdminOrderHistoryEntry; t: T }) {
  const changed = entry.fromStatus !== null && entry.fromStatus !== entry.toStatus;
  const title =
    entry.fromStatus === null
      ? t("admin.order.history.created")
      : changed
        ? t("admin.order.history.moved", {
            from: statusName(t, entry.fromStatus!),
            to: statusName(t, entry.toStatus),
          })
        : (entry.note ?? t("admin.order.history.to", { to: statusName(t, entry.toStatus) }));
  const note = changed || entry.fromStatus === null ? entry.note : null;
  const by =
    entry.source === "admin"
      ? entry.actorName
        ? t("admin.order.history.by.admin", { name: entry.actorName })
        : t("admin.order.history.by.unknown")
      : t(`admin.order.history.by.${entry.source === "customer" ? "customer" : "system"}`);

  return (
    <li className="flex gap-2.5">
      <span aria-hidden="true" className="mt-1.5 size-2 shrink-0 rounded-full bg-primary" />
      <span className="flex min-w-0 flex-col">
        <span dir="auto">{title}</span>
        {note && (
          <span dir="auto" className="text-[13px] text-foreground-soft">
            {note}
          </span>
        )}
        <span className="text-xs text-muted-foreground">
          {by} · {formatDateTime(entry.at)}
        </span>
      </span>
    </li>
  );
}
