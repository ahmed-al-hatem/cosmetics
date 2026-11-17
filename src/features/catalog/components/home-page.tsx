import type { ReactNode } from "react";
import Image from "next/image";
import {
  ClockIcon,
  CreditCardIcon,
  SearchIcon,
  SparklesIcon,
  TruckIcon,
  type LucideIcon,
} from "lucide-react";
import type { Locale } from "next-intl";
import { getTranslations } from "next-intl/server";
import { JsonLd } from "@/components/seo/json-ld";
import { getPathname, Link } from "@/i18n/navigation";
import { formatTry } from "@/utils/format";
import type { HomeBannerView } from "../home";
import type { HomePageData } from "../server/home-page";
import { ProductCard } from "./product-card";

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

      <HomeSearch locale={locale} />
      {data.banner && <PromoBanner banner={data.banner} />}

      {data.categories.length > 0 && (
        <section aria-labelledby="home-categories" className="flex flex-col gap-3">
          <h2 id="home-categories" className="px-3 text-lg leading-snug font-bold md:px-4 lg:px-6">
            {t("categories")}
          </h2>
          <ul className="relative flex [scrollbar-width:none] gap-3 overflow-x-auto px-3 md:flex-wrap md:overflow-visible md:px-4 lg:px-6">
            {data.categories.map((c) => (
              <li key={c.id} className="w-[76px] flex-none md:w-24">
                <Link
                  href={c.href}
                  className="group flex flex-col items-center gap-2 text-center text-caption"
                >
                  <span className="relative flex size-[72px] items-center justify-center overflow-hidden rounded-full bg-accent text-accent-foreground transition-transform group-active:scale-[.96] md:size-20">
                    {c.imageUrl ? (
                      <Image src={c.imageUrl} alt="" fill sizes="80px" className="object-cover" />
                    ) : (
                      <SparklesIcon className="size-[30px]" strokeWidth={1.5} aria-hidden="true" />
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
          <div className="flex items-baseline justify-between px-3 md:px-4 lg:px-6">
            <h2 id="home-featured" className="text-lg leading-snug font-bold">
              {t("featured")}
            </h2>
            <Link
              href="/products"
              className="flex min-h-11 items-center text-sm text-link underline underline-offset-4 hover:text-link-hover"
            >
              {t("viewAll")}
            </Link>
          </div>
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

      <TrustStrip purchase={data.purchase} />
    </main>
  );
}

/**
 * البحث — GET لصفحة كل المنتجات بـ `?q=`. صفحة النتائج بجلسة 6.4 (لحد هداك `q` ما بيفلتر).
 * `getPathname` بيرجّع المسار المترجم (`/منتجات`)؛ `action` نص لأنه form HTML عادي.
 */
async function HomeSearch({ locale }: { locale: Locale }) {
  const t = await getTranslations("home.search");
  return (
    <form
      role="search"
      action={getPathname({ locale, href: "/products" })}
      className="relative mx-3 md:mx-4 lg:mx-6"
    >
      <label htmlFor="q-home" className="sr-only">
        {t("label")}
      </label>
      <input
        id="q-home"
        type="search"
        name="q"
        enterKeyHint="search"
        placeholder={t("placeholder")}
        className="h-12 w-full rounded-full border border-input bg-background ps-4 pe-[52px] text-base placeholder:text-muted-foreground focus-visible:border-ring"
      />
      <button
        type="submit"
        aria-label={t("submit")}
        className="absolute end-0.5 top-0.5 flex size-11 cursor-pointer items-center justify-center rounded-full text-primary hover:bg-accent"
      >
        <SearchIcon className="size-[22px]" strokeWidth={2} aria-hidden="true" />
      </button>
    </form>
  );
}

/** «عرض الأسبوع» — من `settings.home_banner`. DESIGN.md §5: `rounded-2xl` */
async function PromoBanner({ banner }: { banner: HomeBannerView }) {
  const t = await getTranslations("home.banner");
  return (
    <section
      aria-label={t("label")}
      className="relative mx-3 flex flex-col items-start gap-2 overflow-hidden rounded-2xl bg-primary px-[18px] py-[22px] text-primary-foreground md:mx-4 md:px-8 md:py-8 lg:mx-6"
    >
      <span
        aria-hidden="true"
        className="absolute -end-9 -top-10 size-[150px] rounded-full bg-white/10"
      />
      <span
        aria-hidden="true"
        className="absolute end-12 -bottom-14 size-[110px] rounded-full bg-white/[.08]"
      />
      {banner.badge && (
        <span className="relative rounded-full bg-background px-2.5 py-0.5 text-xs font-bold text-foreground">
          {banner.badge}
        </span>
      )}
      <h2 className="relative text-2xl leading-8 font-bold">
        {banner.headline && (
          <span className="block text-[40px] leading-[46px]">{banner.headline}</span>
        )}
        {banner.title}
      </h2>
      {banner.note && <p className="relative text-sm">{banner.note}</p>}
      {banner.href && (
        <Link
          href={banner.href}
          className="relative mt-1.5 flex h-[46px] items-center rounded-full bg-background px-[22px] text-[15px] font-bold text-foreground transition-transform hover:bg-secondary active:scale-[.96]"
        >
          {banner.cta}
        </Link>
      )}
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
    <section aria-label={t("label")} className="mx-3 rounded-lg bg-surface p-3 md:mx-4 lg:mx-6">
      <ul className="flex flex-col gap-2 md:grid md:grid-cols-3">
        {rows.map(({ key, icon: Icon, text }) => (
          <li
            key={key}
            className="flex min-h-12 items-center gap-2.5 rounded-lg bg-background px-3 py-2 text-sm leading-relaxed"
          >
            <Icon
              className="size-[22px] shrink-0 text-primary"
              strokeWidth={1.8}
              aria-hidden="true"
            />
            {text}
          </li>
        ))}
      </ul>
    </section>
  );
}
