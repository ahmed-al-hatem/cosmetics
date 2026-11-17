import { TruckIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { formatTry } from "@/utils/format";

/**
 * شريط الشحن المجاني أعلى كل صفحة (40px) — DESIGN.md §4.
 * `thresholdTry` = null (ما في حد بالإعدادات) ← "شحن لكل ولايات تركيا".
 * زر العملة (₺ / $) بينضاف هون بجلسة 6.3.
 */
export function ShippingStrip({ thresholdTry }: { thresholdTry: number | null }) {
  const t = useTranslations("site.shippingStrip");

  return (
    <div className="border-b border-border bg-background">
      <div className="mx-auto flex h-10 max-w-6xl items-center gap-1.5 px-3 text-caption md:px-4 lg:px-6">
        <TruckIcon
          className="size-[18px] shrink-0 text-primary"
          strokeWidth={1.8}
          aria-hidden="true"
        />
        <p>
          {thresholdTry == null
            ? t("allProvinces")
            : t.rich("freeAbove", {
                amount: formatTry(thresholdTry),
                // المبلغ (‎1,500 ₺) LTR داخل الجملة العربية
                ltr: (chunks) => <span dir="ltr">{chunks}</span>,
              })}
        </p>
      </div>
    </div>
  );
}
