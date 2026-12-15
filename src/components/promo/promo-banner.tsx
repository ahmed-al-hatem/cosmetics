import { StoreImage } from "@/components/store-image";
import type { HomeBannerView } from "@/features/catalog/home";
import { Link } from "@/i18n/navigation";
import { cn } from "@/utils/cn";

/** ألوان الثيم — من tokens المتجر بس (DESIGN.md)، والنص مقروء على كل وحدة */
const THEME = {
  brand: { box: "bg-primary text-primary-foreground", decor: "bg-white/10" },
  buy: { box: "bg-buy text-buy-foreground", decor: "bg-white/25" },
  sale: { box: "bg-sale text-white", decor: "bg-white/10" },
  dark: { box: "bg-foreground text-background", decor: "bg-white/8" },
} as const;

const BUTTON = {
  light: "bg-background text-foreground hover:bg-secondary",
  buy: "bg-buy text-buy-foreground hover:bg-buy-hover",
  // زر برتقالي على ثيم برتقالي ما بيبيّن ← غامق
  dark: "bg-foreground text-background hover:bg-foreground/90",
} as const;

/**
 * بانر الرئيسية («عرض الأسبوع» — DESIGN.md §5: `rounded-2xl`). نفس المكوّن بالرئيسية وبمعاينة
 * لوحة الإعدادات، فالمقاسات بـ container queries (`@xl` = 36rem): المعاينة بإطار موبايل أو عريض
 * بتطلع متل الصفحة الحقيقية. `preview` ← الزر مش رابط.
 */
export function PromoBanner({
  banner,
  label,
  preview = false,
}: {
  banner: HomeBannerView;
  label: string;
  preview?: boolean;
}) {
  const large = banner.size === "large";
  const center = banner.align === "center";
  const bg = banner.image?.layout === "background" ? banner.image : null;
  const side = banner.image?.layout === "side" ? banner.image : null;
  const theme = THEME[banner.theme];
  const button =
    banner.button === "buy" ? (banner.theme === "buy" ? BUTTON.dark : BUTTON.buy) : BUTTON.light;

  // فوق الطيّة بالرئيسية (غالباً عنصر الـ LCP) ← تحميل فوري؛ المعاينة باللوحة عادي
  const eager = preview ? {} : ({ loading: "eager", fetchPriority: "high" } as const);

  const cta = cn(
    "relative mt-1.5 flex h-[46px] items-center rounded-full px-[22px] text-[15px] font-bold transition-transform active:scale-[.96]",
    large && "@xl:h-12 @xl:px-7 @xl:text-base",
    button,
  );

  return (
    <div className="@container">
      <section
        aria-label={label}
        className={cn(
          "relative isolate grid overflow-hidden rounded-2xl",
          bg ? "bg-foreground text-white" : theme.box,
          side && "@xl:grid-cols-[1fr_minmax(0,42%)]",
        )}
      >
        {bg && (
          <>
            <StoreImage
              src={bg.url}
              alt=""
              fill
              {...eager}
              sizes="(min-width: 1280px) 1200px, 100vw"
              className="-z-10 object-cover"
            />
            <span aria-hidden="true" className="absolute inset-0 -z-10 bg-black/50" />
          </>
        )}
        {side && (
          <div className="relative h-40 @xl:order-last @xl:h-auto @xl:min-h-full">
            <StoreImage
              src={side.url}
              alt=""
              fill
              {...eager}
              sizes="(min-width: 768px) 520px, 100vw"
              className="object-cover"
            />
          </div>
        )}

        <div
          className={cn(
            "relative flex flex-col gap-2 overflow-hidden",
            center ? "items-center text-center" : "items-start",
            large
              ? "min-h-[240px] justify-center px-6 py-8 @xl:min-h-[320px] @xl:px-12 @xl:py-12"
              : "px-[18px] py-[22px] @xl:px-8 @xl:py-8",
          )}
        >
          {!bg && !side && (
            <>
              <span
                aria-hidden="true"
                className={cn("absolute -end-9 -top-10 size-[150px] rounded-full", theme.decor)}
              />
              <span
                aria-hidden="true"
                className={cn("absolute end-12 -bottom-14 size-[110px] rounded-full", theme.decor)}
              />
            </>
          )}
          {banner.badge && (
            <span className="relative rounded-full bg-background px-2.5 py-0.5 text-xs font-bold text-foreground">
              {banner.badge}
            </span>
          )}
          <h2
            className={cn(
              "relative text-2xl leading-8 font-bold",
              large && "@xl:text-3xl @xl:leading-10",
            )}
          >
            {banner.headline && (
              <span
                className={cn(
                  "block text-[40px] leading-[46px]",
                  large && "text-[48px] leading-[54px] @xl:text-[64px] @xl:leading-[70px]",
                )}
              >
                {banner.headline}
              </span>
            )}
            {banner.title}
          </h2>
          {banner.note && (
            <p className={cn("relative text-sm", large && "@xl:text-base")}>{banner.note}</p>
          )}
          {banner.href &&
            (preview ? (
              <span className={cta}>{banner.cta}</span>
            ) : (
              <Link href={banner.href} className={cta}>
                {banner.cta}
              </Link>
            ))}
        </div>
      </section>
    </div>
  );
}
