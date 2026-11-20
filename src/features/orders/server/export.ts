import "server-only";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { orderItems, orders } from "@/db/schema";
import { adminOrderTab, type AdminOrdersQuery } from "@/features/orders/admin";
import { writeSheet } from "@/lib/spreadsheet";
import { formatDateTime } from "@/utils/format";
import { usdCentsToInput } from "@/utils/money";
import { searchWhere, tabWhere } from "./admin-orders";

/**
 * تصدير الطلبات لـ Excel (جلسة 8.7) — نفس فلاتر قائمة اللوحة (التبويب، البحث، طريقة الدفع) بدون
 * صفحات، الأحدث أولاً، لحد `ORDERS_EXPORT_MAX`. صف لكل طلب، والبنود بخانة وحدة. الصلاحية بالـ action.
 */

export const ORDERS_EXPORT_MAX = 5000;

/** عناوين الأعمدة والقيم المترجمة (الحالة، الدفع) — من ar.json بالـ action */
export type OrdersExportLabels = {
  columns: Record<(typeof EXPORT_COLUMNS)[number], string>;
  status: (tab: ReturnType<typeof adminOrderTab>) => string;
  payment: (method: string) => string;
  paymentStatus: (status: string) => string;
};

export const EXPORT_COLUMNS = [
  "number",
  "date",
  "status",
  "payment",
  "paymentStatus",
  "customer",
  "phone",
  "email",
  "province",
  "district",
  "address",
  "items",
  "quantity",
  "subtotalTry",
  "shippingTry",
  "totalTry",
  "totalUsd",
  "rate",
  "carrier",
  "tracking",
  "note",
] as const;

export async function exportOrdersFile(
  query: Pick<AdminOrdersQuery, "tab" | "q" | "pay">,
  labels: OrdersExportLabels,
): Promise<{ bytes: Uint8Array; count: number }> {
  const where = and(
    searchWhere(query.q),
    query.pay === "all" ? undefined : eq(orders.paymentMethod, query.pay),
    tabWhere(query.tab),
  );
  const rows = await db
    .select()
    .from(orders)
    .where(where)
    .orderBy(desc(orders.createdAt), desc(orders.orderNumber))
    .limit(ORDERS_EXPORT_MAX);

  const items = rows.length
    ? await db
        .select({
          orderId: orderItems.orderId,
          name: orderItems.productName,
          label: orderItems.variantLabel,
          quantity: orderItems.quantity,
        })
        .from(orderItems)
        .where(
          inArray(
            orderItems.orderId,
            rows.map((r) => r.id),
          ),
        )
        .orderBy(asc(orderItems.id))
    : [];
  const byOrder = new Map<string, typeof items>();
  for (const item of items) {
    byOrder.set(item.orderId, [...(byOrder.get(item.orderId) ?? []), item]);
  }

  const bytes = await writeSheet({
    sheetName: "orders",
    columns: EXPORT_COLUMNS.map((c) => ({
      header: labels.columns[c],
      width: c === "items" || c === "address" ? 48 : c === "number" ? 12 : 18,
    })),
    rows: rows.map((o) => {
      const lines = byOrder.get(o.id) ?? [];
      const a = o.shippingAddress;
      const address = [a.neighborhood, a.street, a.buildingNo, a.apartmentNo, a.postalCode]
        .filter(Boolean)
        .join("، ");
      const values: Record<(typeof EXPORT_COLUMNS)[number], string | number | null> = {
        number: o.orderNumber,
        date: formatDateTime(o.createdAt),
        status: labels.status(adminOrderTab(o)),
        payment: labels.payment(o.paymentMethod),
        paymentStatus: labels.paymentStatus(o.paymentStatus),
        customer: o.customerName,
        phone: o.customerPhone,
        email: o.customerEmail,
        province: a.provinceName,
        district: a.districtName,
        address,
        items: lines
          .map((l) => `${l.name}${l.label ? ` (${l.label})` : ""} × ${l.quantity}`)
          .join("، "),
        quantity: lines.reduce((n, l) => n + l.quantity, 0),
        subtotalTry: o.subtotalTry,
        shippingTry: o.shippingTry,
        totalTry: o.totalTry,
        totalUsd: usdCentsToInput(o.totalUsdCents),
        rate: o.exchangeRate,
        carrier: o.carrierName,
        tracking: o.trackingNumber,
        note: o.customerNote,
      };
      return EXPORT_COLUMNS.map((c) => values[c]);
    }),
  });
  return { bytes, count: rows.length };
}
