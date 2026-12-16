import type { ReactNode } from "react";
import { StoreImage } from "@/components/store-image";
import {
  ArrowRightIcon,
  ClockIcon,
  CreditCardIcon,
  TruckIcon,
  type LucideIcon,
} from "lucide-react";
import type { Locale } from "next-intl";
import { getTranslations } from "next-intl/server";
import { PromoBanner } from "@/components/promo/promo-banner";
import { JsonLd } from "@/components/seo/json-ld";
import { buttonVariants } from "@/components/ui/button";
import type { AppHref } from "@/i18n/absolute-url";
import { Link } from "@/i18n/navigation";
import { cn } from "@/utils/cn";
import { formatTry } from "@/utils/format";
import type { HomePageData } from "../server/home-page";
import { ProductCard } from "./product-card";
import { SearchForm } from "./search-form";

/**
 * الرئيسية — الشاشة `Main` (`start="home"`): بحث، بانر العرض، التصنيفات، منتجات مميزة،
 * شريط الثقة. Server component؛ الكروت بس client. DESIGN.md §4: 20px بين الأقسام، والـ
 * scrollers الأفقية (التصنيفات، المميزة) بتصير صفوف/شبكة من `md`.
 */
export async function HomePage({ locale, data }: { locale: Locale; data: HomePageData }) {
  const t = await getTranslations("home");

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-5 pt-3 pb-6">
      <JsonLd data={data.jsonLd} />
      {/* h1 واحد ثابت للصفحة (البانر ممكن يكون مخفي) */}
      <h1 className="sr-only">{t("heading", { store: data.storeName })}</h1>

      <SearchForm locale={locale} id="q-home" className="mx-3 md:mx-4 lg:mx-6" />
      <div className="mx-3 md:mx-4 lg:mx-6">
        {data.banner ? (
          <PromoBanner banner={data.banner} label={t("banner.label")} />
        ) : (
          <IntroPanel storeName={data.storeName} />
        )}
      </div>

      {data.categories.length > 0 && (
        <section aria-labelledby="home-categories" className="flex flex-col gap-3">
          <SectionHeader id="home-categories" title={t("categories")} />
          {/* موبايل: scroller أفقي. من md: شبكة (4 ← 6) */}
          <ul className="relative flex [scrollbar-width:none] gap-3 overflow-x-auto px-3 md:grid md:grid-cols-4 md:overflow-visible md:px-4 lg:grid-cols-6 lg:px-6">
            {data.categories.map((c, i) => (
              <li key={c.id} className="w-[104px] flex-none md:w-auto">
                <Link
                  href={c.href}
                  className="group flex flex-col gap-2 text-center text-sm leading-snug font-bold"
                >
                  <span className="relative flex aspect-square items-center justify-center overflow-hidden rounded-xl bg-accent text-accent-foreground transition-transform group-active:scale-[.97]">
                    {c.imageUrl ? (
                      <StoreImage
                        src={c.imageUrl}
                        alt=""
                        fill
                        sizes="(max-width: 767px) 104px, (max-width: 1023px) 25vw, 180px"
                        priority={!data.banner && i < 3}
                        className="object-cover transition-transform duration-300 motion-safe:group-hover:scale-105"
                      />
                    ) : (
                      // بدون صورة: أول حرف من الاسم (أوضح من أيقونة وحدة لكل المربعات)
                      <span aria-hidden="true" className="text-[34px] leading-none font-bold">
                        {Array.from(c.name.trim())[0]}
                      </span>
                    )}
                  </span>
                  <span className="line-clamp-2 group-hover:underline">{c.name}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {data.featured.length > 0 && (
        <section aria-labelledby="home-featured" className="flex flex-col gap-3">
          <SectionHeader
            id="home-featured"
            title={t("featured")}
            more={{ href: "/products", label: t("viewAll") }}
          />
          {/* relative: الـ sr-only (absolute) جوا الكروت لازم يضل جوا الـ scroller، وإلا بيوسّع الصفحة */}
          <ul className="relative flex [scrollbar-width:none] gap-3 overflow-x-auto px-3 md:grid md:grid-cols-3 md:overflow-visible md:px-4 lg:grid-cols-4 lg:px-6 xl:grid-cols-5">
            {data.featured.map((p, i) => (
              <li key={p.id} className="flex w-[164px] flex-none md:w-auto">
                <ProductCard product={p} priority={i < 2} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {data.newArrivals.length > 0 && (
        <section aria-labelledby="home-new" className="flex flex-col gap-3">
          <SectionHeader
            id="home-new"
            title={t("newArrivals")}
            more={{ href: "/products", label: t("viewAll") }}
          />
          <ul className="grid grid-cols-2 gap-x-3 gap-y-5 px-3 md:grid-cols-3 md:px-4 lg:grid-cols-4 lg:px-6 xl:grid-cols-5">
            {data.newArrivals.map((p) => (
              <li key={p.id} className="flex">
                <ProductCard product={p} />
              </li>
            ))}
          </ul>
        </section>
      )}

      <TrustStrip purchase={data.purchase} />
    </main>
  );
}

/** عنوان قسم + «عرض الكل» (اختياري) — نفس الشكل لكل أقسام الرئيسية */
function SectionHeader({
  id,
  title,
  more,
}: {
  id: string;
  title: string;
  more?: { href: AppHref; label: string };
}) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-3 px-3 md:px-4 lg:px-6">
      <h2 id={id} className="text-lg leading-snug font-bold md:text-xl">
        {title}
      </h2>
      {more && (
        <Link
          href={more.href}
          className="flex min-h-11 items-center gap-1 text-sm text-link underline-offset-4 hover:text-link-hover hover:underline"
        >
          {more.label}
          <ArrowRightIcon className="size-4 rtl:-scale-x-100" aria-hidden="true" />
        </Link>
      )}
    </div>
  );
}

/**
 * بدل البانر لما يكون مطفي: تعريف قصير بالمتجر + زر للمنتجات. لون المتجر الفاتح (accent) بدون
 * صور ولا تدرّج (DESIGN.md §1) — الزر أخضر لأنه تنقّل مش شراء.
 */
async function IntroPanel({ storeName }: { storeName: string }) {
  const t = await getTranslations("home.intro");
  return (
    <section
      aria-label={t("label")}
      className="flex flex-col gap-4 rounded-xl bg-accent px-5 py-6 md:flex-row md:items-center md:justify-between md:px-8 md:py-8"
    >
      <div className="flex flex-col gap-1.5">
        <p className="text-sm font-bold text-primary">{storeName}</p>
        <p className="text-2xl leading-snug font-bold text-foreground md:text-[28px]">
          {t("title")}
        </p>
        <p className="max-w-xl text-sm leading-relaxed text-foreground-soft md:text-base">
          {t("body")}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Link
          href="/products"
          className={cn(buttonVariants({ variant: "default", size: "default" }), "md:h-12 md:px-6")}
        >
          {t("shop")}
        </Link>
        <Link
          href="/track"
          className={cn(buttonVariants({ variant: "outline", size: "default" }), "md:h-12")}
        >
          {t("track")}
        </Link>
      </div>
    </section>
  );
}

/** شريط الثقة — طرق الدفع وحد الشحن من الإعدادات، وبيوضّح إنه الدفع بالليرة */
async function TrustStrip({ purchase }: { purchase: HomePageData["purchase"] }) {
  const [t, tNotes] = await Promise.all([
    getTranslations("home.trust"),
    getTranslations("catalog.product.notes"),
  ]);
  const ltr = (chunks: ReactNode) => <span dir="ltr">{chunks}</span>;
  const methods = purchase.paymentMethods.map((m) => tNotes(`methods.${m}`)).join(tNotes("or"));

  const rows: { key: string; icon: LucideIcon; text: ReactNode }[] = [
    {
      key: "shipping",
      icon: TruckIcon,
      text:
        purchase.freeShippingAboveTry === null
          ? t("shipping")
          : t.rich("shippingFree", { amount: formatTry(purchase.freeShippingAboveTry), ltr }),
    },
    {
      key: "payment",
      icon: CreditCardIcon,
      text: (
        <span className="flex flex-col">
          <span>{methods ? t("payment", { methods }) : t("paymentTry")}</span>
          <span className="text-xs text-muted-foreground">{t("usdNote")}</span>
        </span>
      ),
    },
    { key: "tracking", icon: ClockIcon, text: t("tracking") },
  ];

  return (
    // سطر واحد بخطوط فاصلة (بدون لوحة رمادي وكروت جوّاتها) — 3 أعمدة من md
    <section aria-label={t("label")} className="mx-3 border-y border-border md:mx-4 lg:mx-6">
      <ul className="flex flex-col divide-y divide-border md:grid md:grid-cols-3 md:divide-x md:divide-y-0">
        {rows.map(({ key, icon: Icon, text }) => (
          <li
            key={key}
            className="flex min-h-16 items-center gap-3 py-3 text-sm leading-relaxed md:px-4 md:first:ps-0 md:last:pe-0"
          >
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-accent text-primary">
              <Icon className="size-5" strokeWidth={1.8} aria-hidden="true" />
            </span>
            {text}
          </li>
        ))}
      </ul>
    </section>
  );
}
