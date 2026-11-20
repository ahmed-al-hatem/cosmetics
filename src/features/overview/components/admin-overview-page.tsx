import type { ComponentProps, ComponentType, SVGProps } from "react";
import { getTranslations } from "next-intl/server";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  ChartLineIcon,
  ChevronLeftIcon,
  CircleCheckIcon,
  CoinsIcon,
  PackageIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { ADMIN_TAB_TONE, type AdminOrderTab } from "@/features/orders/admin";
import type { ActivityEntry, Overview } from "@/features/overview/server/overview";
import { Link } from "@/i18n/navigation";
import { cn } from "@/utils/cn";
import {
  formatDayHeading,
  formatRelative,
  formatTry,
  formatUsdCents,
  formatWeekday,
} from "@/utils/format";
import { dayKeyToDate, niceMax, OVERVIEW_RANGES, type OverviewRange } from "../overview";
import { SalesChart, type SalesBar } from "./sales-chart";

/**
 * نظرة عامة باللوحة (canvas `A-Overview` + `M-Home`): أرقام الفترة مقابل اللي قبلها، «يحتاج إجراء
 * الآن» (روابط للقوائم المفلترة)، المبيعات اليومية لآخر 7 أيام، الطلبات حسب الحالة، الأكثر مبيعاً،
 * سعر الصرف وآخر النشاطات. الموبايل: نفس الترتيب بعمود واحد.
 */

type T = Awaited<ReturnType<typeof getTranslations<"admin.home">>>;
type Href = ComponentProps<typeof Link>["href"];
type Icon = ComponentType<SVGProps<SVGSVGElement>>;

/** رقم للعرض بإشارة (+5 / -3) — داخل `dir="ltr"` */
const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

/** نص لاتيني معزول (LRI…PDI) حتى ما يتقلب جوا الجملة العربية: «⁦+24%⁩»، «⁦#10482⁩» */
const isolate = (text: string) => `⁦${text}⁩`;
const orderRef = (n: number) => isolate(`#${n}`);

/** "34.2150" ← "34.215" */
const rateText = (usdToTry: string) => String(Number(usdToTry));

const STATUS_KEY: Record<string, Exclude<AdminOrderTab, "all" | "review">> = {
  awaiting_payment: "awaiting",
  new: "new",
  processing: "processing",
  shipped: "shipped",
  delivered: "delivered",
  cancelled: "cancelled",
  returned: "returned",
};

export async function AdminOverviewPage({ data }: { data: Overview }) {
  const t = await getTranslations("admin.home");

  return (
    <div className="flex flex-col gap-4 px-3 py-3 md:gap-5 md:px-6 md:py-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[13px] text-muted-foreground">
          {t("today", { date: formatDayHeading(data.now) })}
        </p>
        <RangeToggle range={data.range} t={t} />
      </div>

      <Kpis data={data} t={t} />
      <NeedsActionSection data={data} t={t} />

      <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
        <DailySales data={data} t={t} />
        <StatusesSection data={data} t={t} />
      </div>

      <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
        <TopSection data={data} t={t} />
        <RateSection data={data} t={t} />
      </div>
    </div>
  );
}

function Card({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <section
      className={cn(
        "flex min-w-0 flex-col gap-3.5 rounded-xl border border-border bg-card p-4 md:p-5",
        className,
      )}
    >
      {children}
    </section>
  );
}

function CardHead({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div className="flex flex-col gap-0.5">
      <h2 className="text-lg leading-snug font-bold">{title}</h2>
      {subtitle && <p className="text-[13px] text-muted-foreground">{subtitle}</p>}
    </div>
  );
}

/* ───────────────────────── الفترة ───────────────────────── */

function RangeToggle({ range, t }: { range: OverviewRange; t: T }) {
  return (
    <nav
      aria-label={t("ranges.label")}
      className="flex rounded-xl border border-border bg-card p-1"
    >
      {OVERVIEW_RANGES.map((r) => (
        <Link
          key={r}
          href={{ pathname: "/admin", query: r === "today" ? {} : { range: r } }}
          aria-current={r === range ? "page" : undefined}
          className={cn(
            "flex h-9 min-w-19 items-center justify-center rounded-lg px-3.5 text-sm font-bold transition-colors",
            r === range ? "bg-primary text-primary-foreground" : "hover:bg-muted",
          )}
        >
          {t(`ranges.${r}`)}
        </Link>
      ))}
    </nav>
  );
}

/* ───────────────────────── الأرقام ───────────────────────── */

/** `sign`: 1 زيادة، -1 نقص، 0 بدون تغيير */
type Delta = { text: string; sign: number } | null;

function Kpis({ data, t }: { data: Overview; t: T }) {
  const { current, deltas } = data.kpis;
  const pct = (v: number | null): Delta =>
    v === null
      ? null
      : { text: isolate(t("kpis.deltaPercent", { value: signed(v) })), sign: Math.sign(v) };
  const cards: { key: string; icon: Icon; value: string; sub?: string; delta: Delta }[] = [
    {
      key: "sales",
      icon: ChartLineIcon,
      value: formatTry(current.salesTry),
      sub: current.salesUsdCents
        ? t("kpis.usd", { amount: formatUsdCents(current.salesUsdCents) })
        : undefined,
      delta: pct(deltas.sales),
    },
    {
      key: "orders",
      icon: PackageIcon,
      value: String(current.orders),
      delta: { text: isolate(signed(deltas.orders)), sign: Math.sign(deltas.orders) },
    },
    {
      key: "average",
      icon: CoinsIcon,
      value: formatTry(current.averageTry),
      delta: pct(deltas.average),
    },
    {
      key: "paidRate",
      icon: CircleCheckIcon,
      value:
        current.paidRate === null ? t("kpis.noRate") : t("kpis.rate", { value: current.paidRate }),
      delta:
        deltas.paidRate === null
          ? null
          : {
              text: t("kpis.deltaPoints", {
                value: isolate(signed(deltas.paidRate)),
                count: Math.abs(deltas.paidRate),
              }),
              sign: Math.sign(deltas.paidRate),
            },
    },
  ];

  return (
    <section aria-label={t("kpis.label")} className="flex flex-col gap-2">
      <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        {cards.map((card) => (
          <li
            key={card.key}
            className="flex min-w-0 flex-col gap-1.5 rounded-xl border border-border bg-card p-3.5 md:gap-2.5 md:p-5"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-bold text-muted-foreground">
                {t(`kpis.${card.key}` as "kpis.sales")}
              </span>
              <span className="hidden size-9 shrink-0 items-center justify-center rounded-lg bg-accent text-primary-hover md:flex">
                <card.icon className="size-5" strokeWidth={1.8} aria-hidden="true" />
              </span>
            </div>
            <div className="flex flex-wrap items-baseline gap-x-2">
              <span className="text-2xl leading-tight font-bold whitespace-nowrap tabular-nums md:text-3xl">
                {card.value}
              </span>
              {card.sub && (
                <span
                  dir="ltr"
                  className="text-xs whitespace-nowrap text-muted-foreground md:text-[13px]"
                >
                  {card.sub}
                </span>
              )}
            </div>
            <DeltaBadge delta={card.delta} t={t} />
          </li>
        ))}
      </ul>
      <p className="text-xs leading-relaxed text-muted-foreground">
        {t(`compare.${data.range}`)}. {t("kpis.note")}
      </p>
    </section>
  );
}

function DeltaBadge({ delta, t }: { delta: Delta; t: T }) {
  if (!delta) {
    return <span className="text-xs text-muted-foreground">{t("kpis.noCompare")}</span>;
  }
  const Arrow = delta.sign > 0 ? ArrowUpIcon : delta.sign < 0 ? ArrowDownIcon : null;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 self-start rounded-full px-2 py-0.5 text-xs font-bold",
        delta.sign > 0
          ? "bg-accent text-primary-hover"
          : delta.sign < 0
            ? "bg-error text-error-foreground"
            : "bg-muted text-foreground-soft",
      )}
    >
      {Arrow && <Arrow className="size-3" strokeWidth={3} aria-hidden="true" />}
      {Arrow && <span className="sr-only">{delta.sign > 0 ? t("kpis.up") : t("kpis.down")}</span>}
      <span className="tabular-nums">{delta.text}</span>
    </span>
  );
}

/* ───────────────────────── يحتاج إجراء ───────────────────────── */

function NeedsActionSection({ data, t }: { data: Overview; t: T }) {
  const n = data.needsAction;
  const items: { key: keyof typeof n; href: Href; tone: string }[] = [
    {
      key: "review",
      href: { pathname: "/admin/orders", query: { tab: "review" } },
      tone: "bg-info text-info-foreground",
    },
    {
      key: "dueSoon",
      href: { pathname: "/admin/orders", query: { tab: "awaiting" } },
      tone: "bg-warning text-warning-foreground",
    },
    {
      key: "new",
      href: { pathname: "/admin/orders", query: { tab: "new" } },
      tone: "bg-accent text-primary-hover",
    },
    {
      key: "processing",
      href: { pathname: "/admin/orders", query: { tab: "processing" } },
      tone: "bg-accent text-primary-hover",
    },
    { key: "lowStock", href: "/admin/inventory", tone: "bg-error text-error-foreground" },
  ];

  return (
    <Card>
      <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
        <h2 className="text-lg leading-snug font-bold">{t("todo.title")}</h2>
        <span className="hidden text-[13px] text-muted-foreground md:inline">{t("todo.hint")}</span>
      </div>
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-[repeat(auto-fit,minmax(13rem,1fr))]">
        {items.map((item) => {
          const count = n[item.key];
          const active = count > 0;
          return (
            <li key={item.key}>
              <Link
                href={item.href}
                className={cn(
                  "flex min-h-17 items-center gap-3 rounded-xl border px-3.5 py-3 transition-colors md:min-h-19",
                  active
                    ? cn("border-transparent hover:brightness-95", item.tone)
                    : "border-border bg-surface text-foreground hover:bg-muted",
                )}
              >
                <span
                  className={cn(
                    "min-w-7 text-[26px] leading-8 font-bold tabular-nums",
                    !active && "text-muted-foreground",
                  )}
                >
                  {count}
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="font-bold text-foreground">{t(`todo.${item.key}.label`)}</span>
                  <span className="text-xs text-muted-foreground">
                    {t(`todo.${item.key}.hint`)}
                  </span>
                </span>
                <ChevronLeftIcon
                  className="size-[18px] shrink-0 text-foreground rtl:-scale-x-100"
                  aria-hidden="true"
                />
              </Link>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

/* ───────────────────────── المبيعات اليومية ───────────────────────── */

function DailySales({ data, t }: { data: Overview; t: T }) {
  const max = niceMax(Math.max(...data.daily.map((d) => d.salesTry)));
  const total = data.daily.reduce((sum, d) => sum + d.salesTry, 0);
  const bars: SalesBar[] = data.daily.map((d, i) => {
    const isToday = i === data.daily.length - 1;
    return {
      day: d.day,
      label: isToday ? t("sales.today") : formatWeekday(dayKeyToDate(d.day)),
      amount: formatTry(d.salesTry),
      orders: d.orders,
      pct: (d.salesTry / max) * 100,
      isToday,
    };
  });
  // أرقام المحور بدون رمز العملة (العنوان بيقول «بالليرة»)
  const plain = (v: number) => formatTry(v).replace(/[^\d,.]/g, "");

  return (
    <SalesChart
      title={t("sales.title")}
      subtitle={t("sales.subtitle", { total: formatTry(total) })}
      bars={bars}
      axis={[plain(max), plain(max / 2), "0"]}
    />
  );
}

/* ───────────────────────── حسب الحالة ───────────────────────── */

async function StatusesSection({ data, t }: { data: Overview; t: T }) {
  const tStatus = await getTranslations("admin.status");
  const rows = data.statuses.filter((s) => s.n > 0);
  const max = Math.max(1, ...rows.map((s) => s.n));

  return (
    <Card className="lg:flex-1">
      <CardHead title={t("statuses.title")} subtitle={t(`statuses.range.${data.range}`)} />
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("statuses.empty")}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {rows.map((s) => (
            <li key={s.tab}>
              <Link
                href={{ pathname: "/admin/orders", query: { tab: s.tab } }}
                className="flex flex-col gap-1.5 rounded-md hover:text-primary-hover"
              >
                <span className="flex items-center justify-between gap-2 text-sm">
                  <span className="flex items-center gap-2">
                    <span
                      aria-hidden="true"
                      className={cn("size-2.5 rounded-full", ADMIN_TAB_TONE[s.tab])}
                    />
                    {tStatus(s.tab)}
                  </span>
                  <span className="font-bold tabular-nums">{s.n}</span>
                </span>
                <span aria-hidden="true" className="h-2 rounded-full bg-muted">
                  <span
                    className="block h-full rounded-full bg-primary"
                    style={{ width: `${Math.max(4, (s.n / max) * 100)}%` }}
                  />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/* ───────────────────────── الأكثر مبيعاً ───────────────────────── */

function TopSection({ data, t }: { data: Overview; t: T }) {
  return (
    <Card className="lg:flex-[2]">
      <div className="flex items-start justify-between gap-2">
        <CardHead title={t("top.title")} subtitle={t("top.subtitle")} />
        <Link
          href="/admin/products"
          className="shrink-0 py-1 text-sm font-bold text-link hover:text-link-hover hover:underline"
        >
          {t("top.all")}
        </Link>
      </div>
      {data.top.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("top.empty")}</p>
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-[13px] text-muted-foreground">
              <th scope="col" className="w-7 py-2 text-start font-bold">
                {t("top.rank")}
              </th>
              <th scope="col" className="py-2 text-start font-bold">
                {t("top.product")}
              </th>
              <th scope="col" className="py-2 ps-2 text-end font-bold">
                {t("top.sold")}
              </th>
              <th scope="col" className="py-2 ps-2 text-end font-bold">
                {t("top.revenue")}
              </th>
            </tr>
          </thead>
          <tbody>
            {data.top.map((p, i) => (
              <tr
                key={p.productId ?? `deleted-${p.name}`}
                className="border-b border-muted last:border-0"
              >
                <td className="py-2.5 text-muted-foreground tabular-nums">{i + 1}</td>
                <td className="py-2.5 leading-snug">
                  {p.productId ? (
                    <Link
                      href={{
                        pathname: "/admin/products/[id]",
                        params: { id: String(p.productId) },
                      }}
                      className="hover:text-primary-hover hover:underline"
                    >
                      {p.name}
                    </Link>
                  ) : (
                    p.name
                  )}
                </td>
                <td className="py-2.5 ps-2 text-end tabular-nums">{p.quantity}</td>
                <td className="py-2.5 ps-2 text-end font-bold whitespace-nowrap tabular-nums">
                  {formatTry(p.revenueTry)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  );
}

/* ───────────────────────── سعر الصرف والنشاطات ───────────────────────── */

async function RateSection({ data, t }: { data: Overview; t: T }) {
  const { rate, now } = data;

  return (
    <Card className="lg:flex-1">
      <h2 className="text-lg leading-snug font-bold">{t("rate.title")}</h2>
      {rate ? (
        <>
          <span dir="ltr" className="text-end text-3xl leading-9 font-bold tabular-nums">
            {t("rate.value", { rate: rateText(rate.usdToTry) })}
          </span>
          <p className="text-[13px] leading-relaxed text-muted-foreground">
            {rate.by
              ? t("rate.updatedBy", { who: rate.by, when: formatRelative(rate.at, now) })
              : t("rate.updated", { when: formatRelative(rate.at, now) })}{" "}
            {t("rate.note")}
          </p>
        </>
      ) : (
        <p className="text-sm text-error-foreground">{t("rate.none")}</p>
      )}
      <Button asChild variant="outline">
        <Link href="/admin/settings">{t("rate.edit")}</Link>
      </Button>

      <div className="flex flex-col gap-2 border-t border-muted pt-3">
        <h3 className="text-sm font-bold">{t("activity.title")}</h3>
        {data.activity.length === 0 ? (
          <p className="text-[13px] text-muted-foreground">{t("activity.empty")}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {await Promise.all(
              data.activity.map(async (entry) => (
                <li key={entry.id} className="flex gap-2 text-[13px] leading-relaxed">
                  <span
                    aria-hidden="true"
                    className="mt-1.5 size-2 shrink-0 rounded-full bg-primary"
                  />
                  <span className="min-w-0 flex-1">{await activityText(entry, t)}</span>
                  <span className="shrink-0 text-muted-foreground">
                    {formatRelative(entry.at, now)}
                  </span>
                </li>
              )),
            )}
          </ul>
        )}
      </div>
    </Card>
  );
}

async function activityText(entry: ActivityEntry, t: T) {
  switch (entry.kind) {
    case "status": {
      const number = orderRef(entry.orderNumber);
      const href = {
        pathname: "/admin/orders/[number]",
        params: { number: String(entry.orderNumber) },
      } as const;
      const text =
        entry.from === entry.to
          ? t("activity.orderUpdate", { actor: entry.actor, number })
          : t("activity.status", {
              actor: entry.actor,
              number,
              status: (await getTranslations("admin.status"))(STATUS_KEY[entry.to]),
            });
      return (
        <Link href={href} className="hover:text-primary-hover hover:underline">
          {text}
        </Link>
      );
    }
    case "stock": {
      const tTypes = await getTranslations("admin.inventory.types");
      const product = entry.label ? `⁨${entry.name}⁩ · ⁨${entry.label}⁩` : entry.name;
      return t("activity.stock", {
        actor: entry.actor,
        type: tTypes(entry.type),
        delta: isolate(signed(entry.delta)),
        product,
      });
    }
    case "rate":
      return t("activity.rate", { actor: entry.actor, rate: isolate(rateText(entry.usdToTry)) });
  }
}
