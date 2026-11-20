import type { orderStatusEnum, paymentMethodEnum } from "@/db/schema";
import { parseOrderNumber } from "./track";

/**
 * قائمة الطلبات باللوحة (`/admin/orders`) — منطق نقي: التبويبات، فلاتر الرابط، ولون الحالة.
 * الفلاتر بالـ URL (`?tab=&q=&pay=&page=`) حتى الأدمنين يتشاركوا الرابط.
 */

type OrderStatus = (typeof orderStatusEnum.enumValues)[number];
type PaymentMethod = (typeof paymentMethodEnum.enumValues)[number];

export const ADMIN_ORDERS_PAGE_SIZE = 25;

/**
 * `review` = حوالة رفع الزبون إشعارها وبتستنى المراجعة (awaiting_payment + submitted).
 * `awaiting` = بانتظار الدفع بدون إشعار قيد المراجعة. الباقي = الحالة نفسها.
 */
export const ADMIN_ORDER_TABS = [
  "all",
  "review",
  "awaiting",
  "new",
  "processing",
  "shipped",
  "delivered",
  "cancelled",
  "returned",
] as const;
export type AdminOrderTab = (typeof ADMIN_ORDER_TABS)[number];

export const ADMIN_PAYMENT_FILTERS = ["all", "bank_transfer", "whatsapp", "cod"] as const;
export type AdminPaymentFilter = (typeof ADMIN_PAYMENT_FILTERS)[number];

export type AdminOrdersQuery = {
  tab: AdminOrderTab;
  q: string;
  pay: AdminPaymentFilter;
  page: number;
};

type RawParams = Record<string, string | string[] | undefined>;

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

/** searchParams ← فلاتر صالحة. أي قيمة غريبة ← الافتراضي (ما في 400 بسبب رابط قديم) */
export function parseAdminOrdersQuery(params: RawParams): AdminOrdersQuery {
  const tab = first(params.tab);
  const pay = first(params.pay);
  const page = Number(first(params.page));
  return {
    tab: (ADMIN_ORDER_TABS as readonly string[]).includes(tab) ? (tab as AdminOrderTab) : "all",
    q: first(params.q).trim().slice(0, 100),
    pay: (ADMIN_PAYMENT_FILTERS as readonly string[]).includes(pay)
      ? (pay as AdminPaymentFilter)
      : "all",
    page: Number.isInteger(page) && page > 0 ? page : 1,
  };
}

/** الفلاتر ← query للرابط، بدون القيم الافتراضية (رابط نظيف) */
export function adminOrdersHref(query: Partial<AdminOrdersQuery>): Record<string, string> {
  const out: Record<string, string> = {};
  if (query.tab && query.tab !== "all") out.tab = query.tab;
  if (query.q) out.q = query.q;
  if (query.pay && query.pay !== "all") out.pay = query.pay;
  if (query.page && query.page > 1) out.page = String(query.page);
  return out;
}

/** البحث: رقم الطلب (`#10482` / `SK-10482`)، أرقام الهاتف، أو الاسم */
export type AdminOrderSearch =
  | { kind: "none" }
  | { kind: "number"; orderNumber: number; text: string; digits: string }
  | { kind: "text"; text: string; digits: string };

export function parseAdminOrderSearch(q: string): AdminOrderSearch {
  const text = q.trim();
  if (!text) return { kind: "none" };
  const all = text.replace(/\D/g, "");
  // جزء من هاتف بس إذا 7 أرقام أو أكتر — وإلا رقم الطلب (10482) كان يلاقي هواتف فيها «10482»
  const digits = all.length >= 7 ? all : "";
  const orderNumber = parseOrderNumber(text);
  if (orderNumber !== null) return { kind: "number", orderNumber, text, digits };
  return { kind: "text", text, digits };
}

/** تبويب الطلب (للـ badge بالقائمة والتفاصيل) */
export function adminOrderTab(order: {
  status: OrderStatus;
  paymentStatus: string;
}): Exclude<AdminOrderTab, "all"> {
  if (order.status === "awaiting_payment") {
    return order.paymentStatus === "submitted" ? "review" : "awaiting";
  }
  return order.status;
}

/** لون الشارة لكل تبويب — أزواج DESIGN.md §2 */
export const ADMIN_TAB_TONE: Record<Exclude<AdminOrderTab, "all">, string> = {
  review: "bg-info text-info-foreground",
  awaiting: "bg-warning text-warning-foreground",
  new: "bg-accent text-primary-hover",
  processing: "bg-accent text-primary-hover",
  shipped: "bg-shipped text-shipped-foreground",
  delivered: "bg-surface text-foreground",
  cancelled: "bg-disabled text-foreground-soft",
  returned: "bg-error text-error-foreground",
};

export const PAYMENT_METHODS: readonly PaymentMethod[] = ["bank_transfer", "whatsapp", "cod"];

/** الحجز بينتهي خلال ساعات قليلة ← أحمر بالقائمة */
export const DUE_SOON_MS = 6 * 3_600_000;
