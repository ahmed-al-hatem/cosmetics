"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { SearchIcon } from "lucide-react";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ADMIN_PAYMENT_FILTERS,
  adminOrdersHref,
  type AdminOrdersQuery,
  type AdminPaymentFilter,
} from "@/features/orders/admin";
import { useRouter } from "@/i18n/navigation";

/**
 * البحث وفلتر الدفع لقائمة الطلبات — بيكتبوا بالرابط (`router.replace`) والسيرفر بيرجع القائمة.
 * أي تغيير بيرجّع لأول صفحة؛ التبويب بيضل.
 */
export function AdminOrdersFilters({ query }: { query: AdminOrdersQuery }) {
  const t = useTranslations("admin.orders");
  const tPay = useTranslations("admin.payment");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [q, setQ] = useState(query.q);

  function go(next: Partial<AdminOrdersQuery>) {
    const merged = { ...query, ...next, page: 1 };
    startTransition(() => {
      router.replace({ pathname: "/admin/orders", query: adminOrdersHref(merged) });
    });
  }

  return (
    <form
      role="search"
      aria-busy={pending || undefined}
      className="flex flex-wrap items-end gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        go({ q: q.trim() });
      }}
    >
      <div className="flex min-w-0 flex-[2_1_260px] flex-col gap-1.5">
        <label htmlFor="admin-orders-q" className="text-[13px] font-bold max-md:sr-only">
          {t("search.label")}
        </label>
        <div className="relative">
          <SearchIcon
            className="pointer-events-none absolute start-3.5 top-1/2 size-5 -translate-y-1/2 text-muted-foreground"
            strokeWidth={1.8}
            aria-hidden="true"
          />
          <Input
            id="admin-orders-q"
            type="search"
            enterKeyHint="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t("search.placeholder")}
            className="h-11 ps-11 max-md:rounded-full"
          />
        </div>
      </div>
      <div className="flex min-w-0 flex-[1_1_180px] flex-col gap-1.5">
        <span id="admin-orders-pay" className="text-[13px] font-bold max-md:sr-only">
          {t("pay.label")}
        </span>
        <Select
          value={query.pay}
          onValueChange={(value) => go({ pay: value as AdminPaymentFilter, q: q.trim() })}
        >
          <SelectTrigger
            aria-labelledby="admin-orders-pay"
            className="w-full data-[size=default]:h-11"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {ADMIN_PAYMENT_FILTERS.map((p) => (
              <SelectItem key={p} value={p}>
                {p === "all" ? t("pay.all") : tPay(p)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <button type="submit" className="sr-only">
        {t("search.submit")}
      </button>
    </form>
  );
}
