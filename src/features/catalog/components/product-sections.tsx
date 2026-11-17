import { ChevronDownIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";
import type { ProductDetail } from "../product";

const SECTIONS = ["description", "usage", "ingredients", "warnings"] as const;

/**
 * الأكورديون (S-Product): الوصف، طريقة الاستخدام، المكونات، التحذيرات — الفاضي ما بينعرض.
 * `<details name>` بدون JS: واحد مفتوح بنفس الوقت، والنص كله بالـ HTML (جوجل بيقراه حتى المسكّر).
 * الأول مفتوح افتراضياً. النص عادي من الأدمن (`whitespace-pre-line` للأسطر).
 */
export async function ProductSections({ product }: { product: ProductDetail }) {
  const t = await getTranslations("catalog.product.sections");
  const present = SECTIONS.filter((key) => product[key]);
  if (present.length === 0) return null;

  return (
    <section className="flex flex-col border-t border-border">
      {present.map((key, i) => (
        <details
          key={key}
          name="product-sections"
          open={i === 0}
          className="group border-b border-border"
        >
          <summary className="flex min-h-[52px] cursor-pointer list-none items-center justify-between gap-2 text-base font-bold [&::-webkit-details-marker]:hidden">
            <h2>{t(key)}</h2>
            <ChevronDownIcon
              className="size-5 shrink-0 transition-transform duration-200 group-open:rotate-180"
              strokeWidth={2}
              aria-hidden="true"
            />
          </summary>
          <p className="animate-rise pb-3.5 text-sm leading-relaxed whitespace-pre-line text-foreground-soft">
            {product[key]}
          </p>
        </details>
      ))}
    </section>
  );
}
