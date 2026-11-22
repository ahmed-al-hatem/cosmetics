import type { ReactNode } from "react";
import { ClockIcon, CreditCardIcon, TruckIcon, type LucideIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";
import type { PurchaseInfo } from "@/features/settings/server/settings";
import { formatTry } from "@/utils/format";

/**
 * ملاحظات الشحن والدفع بصفحة المنتج (S-Product) — من الإعدادات، مش نص ثابت: حد الشحن المجاني،
 * الأجرة الثابتة إذا موجودة، طرق الدفع المفعّلة، ومهلة الحجز. Server component.
 */
export async function ProductNotes({ info }: { info: PurchaseInfo }) {
  const t = await getTranslations("catalog.product.notes");
  const ltr = (chunks: ReactNode) => <span dir="ltr">{chunks}</span>;

  const fee = info.flatShippingTry === null ? null : formatTry(info.flatShippingTry);
  const amount = info.freeShippingAboveTry === null ? null : formatTry(info.freeShippingAboveTry);
  const shipping =
    fee !== null && amount !== null
      ? t.rich("shippingFlatFree", { fee, amount, ltr })
      : fee !== null
        ? t.rich("shippingFlat", { fee, ltr })
        : amount !== null
          ? t.rich("shippingFree", { amount, ltr })
          : t("shipping");

  const rows: { key: string; icon: LucideIcon; text: ReactNode }[] = [
    { key: "shipping", icon: TruckIcon, text: shipping },
  ];
  if (info.paymentMethods.length > 0) {
    rows.push({
      key: "payment",
      icon: CreditCardIcon,
      text: t("payment", {
        methods: info.paymentMethods.map((m) => t(`methods.${m}`)).join(t("or")),
      }),
    });
  }
  if (info.reservationHours !== null) {
    rows.push({
      key: "reservation",
      icon: ClockIcon,
      text: t("reservation", { hours: info.reservationHours }),
    });
  }

  return (
    <ul aria-label={t("label")} className="flex flex-col rounded-lg border border-border px-3 py-1">
      {rows.map(({ key, icon: Icon, text }) => (
        <li
          key={key}
          className="flex min-h-14 items-center gap-3 border-b border-border py-2 text-sm leading-relaxed last:border-b-0"
        >
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-accent text-primary">
            <Icon className="size-[18px]" strokeWidth={1.8} aria-hidden="true" />
          </span>
          <span>{text}</span>
        </li>
      ))}
    </ul>
  );
}
