import "server-only";
import { and, asc, count, desc, eq, ilike, ne, or, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db";
import {
  orderItems,
  orderStatusHistory,
  orders,
  paymentReceipts,
  users,
  type AddressSnapshot,
} from "@/db/schema";
import { getReceiptUrl } from "@/features/payments/server/receipts";
import {
  ADMIN_ORDER_TABS,
  ADMIN_ORDERS_PAGE_SIZE,
  type AdminOrderTab,
  type AdminOrdersQuery,
  parseAdminOrderSearch,
} from "@/features/orders/admin";

/**
 * قراءات اللوحة للطلبات. الصلاحية من الـ layout (`requireAdminPage`) — هالملف ما بيتحقق بنفسه،
 * فما بيستدعيه غير صفحات تحت `(admin)` (والـ signed URL تبع الإشعار بيتحقق من الأدمن تاني).
 */

type Order = typeof orders.$inferSelect;

/* ───────────────────────── List ───────────────────────── */

export type AdminOrderRow = {
  id: string;
  orderNumber: number;
  customerName: string;
  customerPhone: string;
  totalTry: number;
  paymentMethod: Order["paymentMethod"];
  status: Order["status"];
  paymentStatus: Order["paymentStatus"];
  paymentDueAt: Date | null;
  createdAt: Date;
};

export type AdminOrdersList = {
  rows: AdminOrderRow[];
  /** عدد الطلبات بالتبويب الحالي (مع البحث والدفع) */
  total: number;
  page: number;
  pageCount: number;
  /** عدد كل تبويب مع البحث وفلتر الدفع (بدون فلتر التبويب) */
  tabCounts: Record<AdminOrderTab, number>;
};

const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

export function searchWhere(q: string): SQL | undefined {
  const search = parseAdminOrderSearch(q);
  if (search.kind === "none") return undefined;
  const phone = search.digits
    ? sql`regexp_replace(${orders.customerPhone}, '\\D', '', 'g') like ${`%${search.digits}%`}`
    : undefined;
  if (search.kind === "number") {
    return or(eq(orders.orderNumber, search.orderNumber), phone);
  }
  return or(ilike(orders.customerName, `%${escapeLike(search.text)}%`), phone);
}

export function tabWhere(tab: AdminOrderTab): SQL | undefined {
  switch (tab) {
    case "all":
      return undefined;
    case "review":
      return and(eq(orders.status, "awaiting_payment"), eq(orders.paymentStatus, "submitted"));
    case "awaiting":
      return and(eq(orders.status, "awaiting_payment"), ne(orders.paymentStatus, "submitted"));
    default:
      return eq(orders.status, tab);
  }
}

export async function listAdminOrders(query: AdminOrdersQuery): Promise<AdminOrdersList> {
  const base = and(
    searchWhere(query.q),
    query.pay === "all" ? undefined : eq(orders.paymentMethod, query.pay),
  );
  const where = and(base, tabWhere(query.tab));

  const [tabCounts, [{ total }]] = await Promise.all([
    countByTab(base),
    db.select({ total: count() }).from(orders).where(where),
  ]);

  const pageCount = Math.max(1, Math.ceil(total / ADMIN_ORDERS_PAGE_SIZE));
  const page = Math.min(query.page, pageCount);

  const rows = await db
    .select({
      id: orders.id,
      orderNumber: orders.orderNumber,
      customerName: orders.customerName,
      customerPhone: orders.customerPhone,
      totalTry: orders.totalTry,
      paymentMethod: orders.paymentMethod,
      status: orders.status,
      paymentStatus: orders.paymentStatus,
      paymentDueAt: orders.paymentDueAt,
      createdAt: orders.createdAt,
    })
    .from(orders)
    .where(where)
    .orderBy(desc(orders.createdAt), desc(orders.orderNumber))
    .limit(ADMIN_ORDERS_PAGE_SIZE)
    .offset((page - 1) * ADMIN_ORDERS_PAGE_SIZE);

  return { rows, total, page, pageCount, tabCounts };
}

async function countByTab(where?: SQL): Promise<Record<AdminOrderTab, number>> {
  const groups = await db
    .select({
      status: orders.status,
      submitted: sql<boolean>`${orders.paymentStatus} = 'submitted'`,
      n: count(),
    })
    .from(orders)
    .where(where)
    .groupBy(orders.status, sql`${orders.paymentStatus} = 'submitted'`);

  const counts = Object.fromEntries(ADMIN_ORDER_TABS.map((t) => [t, 0])) as Record<
    AdminOrderTab,
    number
  >;
  for (const g of groups) {
    counts.all += g.n;
    if (g.status === "awaiting_payment") counts[g.submitted ? "review" : "awaiting"] += g.n;
    else counts[g.status] += g.n;
  }
  return counts;
}

/** شارة «الطلبات» بالقائمة الجانبية والتبويبات: إشعارات للمراجعة + بانتظار الدفع + جديد */
export async function countOrdersNeedingAction(): Promise<number> {
  const counts = await countByTab();
  return counts.review + counts.awaiting + counts.new;
}

/* ───────────────────────── Detail ───────────────────────── */

export type AdminOrderHistoryEntry = {
  id: number;
  fromStatus: Order["status"] | null;
  toStatus: Order["status"];
  source: string;
  actorName: string | null;
  note: string | null;
  at: Date;
};

export type AdminOrderReceipt = {
  id: number;
  review: "pending" | "approved" | "rejected";
  mimeType: string;
  sizeBytes: number;
  uploadedAt: Date;
  reviewedAt: Date | null;
  reviewerName: string | null;
  rejectionReason: string | null;
  /** رابط موقّع 5 دقائق — للإشعار المعلّق بس (إعادة تحميل الصفحة بتجدّده) */
  url: string | null;
};

export type AdminOrderDetail = {
  id: string;
  orderNumber: number;
  trackingToken: string;
  status: Order["status"];
  paymentMethod: Order["paymentMethod"];
  paymentStatus: Order["paymentStatus"];
  paymentDueAt: Date | null;
  createdAt: Date;
  customerName: string;
  customerPhone: string;
  customerEmail: string | null;
  customerNote: string | null;
  isGuest: boolean;
  address: AddressSnapshot;
  exchangeRate: string;
  subtotalTry: number;
  shippingTry: number;
  discountTry: number;
  totalTry: number;
  totalUsdCents: number;
  carrierName: string | null;
  trackingNumber: string | null;
  cancelReason: string | null;
  items: {
    id: number;
    name: string;
    label: string | null;
    sku: string | null;
    quantity: number;
    unitPriceTry: number;
    lineTotalTry: number;
  }[];
  /** الأحدث أول */
  receipts: AdminOrderReceipt[];
  /** الأحدث أول */
  history: AdminOrderHistoryEntry[];
};

export async function loadAdminOrder(
  orderNumber: number,
  actorId: string,
): Promise<AdminOrderDetail | null> {
  const [order] = await db.select().from(orders).where(eq(orders.orderNumber, orderNumber));
  if (!order) return null;

  const reviewer = alias(users, "reviewer");
  const [items, receipts, history] = await Promise.all([
    db
      .select({
        id: orderItems.id,
        name: orderItems.productName,
        label: orderItems.variantLabel,
        sku: orderItems.sku,
        quantity: orderItems.quantity,
        unitPriceTry: orderItems.unitPriceTry,
        lineTotalTry: orderItems.lineTotalTry,
      })
      .from(orderItems)
      .where(eq(orderItems.orderId, order.id))
      .orderBy(asc(orderItems.id)),
    db
      .select({
        id: paymentReceipts.id,
        review: paymentReceipts.review,
        mimeType: paymentReceipts.mimeType,
        sizeBytes: paymentReceipts.sizeBytes,
        uploadedAt: paymentReceipts.uploadedAt,
        reviewedAt: paymentReceipts.reviewedAt,
        reviewerName: reviewer.name,
        rejectionReason: paymentReceipts.rejectionReason,
      })
      .from(paymentReceipts)
      .leftJoin(reviewer, eq(reviewer.id, paymentReceipts.reviewedBy))
      .where(eq(paymentReceipts.orderId, order.id))
      .orderBy(desc(paymentReceipts.uploadedAt), desc(paymentReceipts.id)),
    db
      .select({
        id: orderStatusHistory.id,
        fromStatus: orderStatusHistory.fromStatus,
        toStatus: orderStatusHistory.toStatus,
        source: orderStatusHistory.source,
        actorName: users.name,
        note: orderStatusHistory.note,
        at: orderStatusHistory.createdAt,
      })
      .from(orderStatusHistory)
      .leftJoin(users, eq(users.id, orderStatusHistory.changedBy))
      .where(eq(orderStatusHistory.orderId, order.id))
      .orderBy(desc(orderStatusHistory.createdAt), desc(orderStatusHistory.id)),
  ]);

  const withUrls = await Promise.all(
    receipts.map(async (r) => ({
      ...r,
      url: r.review === "pending" ? await signedUrlOrNull(r.id, actorId) : null,
    })),
  );

  return {
    id: order.id,
    orderNumber: order.orderNumber,
    trackingToken: order.trackingToken,
    status: order.status,
    paymentMethod: order.paymentMethod,
    paymentStatus: order.paymentStatus,
    paymentDueAt: order.paymentDueAt,
    createdAt: order.createdAt,
    customerName: order.customerName,
    customerPhone: order.customerPhone,
    customerEmail: order.customerEmail,
    customerNote: order.customerNote,
    isGuest: order.userId === null,
    address: order.shippingAddress,
    exchangeRate: order.exchangeRate,
    subtotalTry: order.subtotalTry,
    shippingTry: order.shippingTry,
    discountTry: order.discountTry,
    totalTry: order.totalTry,
    totalUsdCents: order.totalUsdCents,
    carrierName: order.carrierName,
    trackingNumber: order.trackingNumber,
    cancelReason: order.cancelReason,
    items,
    receipts: withUrls,
    history,
  };
}

/** R2 مش متاح (مثلاً بيئة بدون مفاتيح) ← الصفحة بتعرض بدون معاينة بدل ما تنكسر */
async function signedUrlOrNull(receiptId: number, actorId: string): Promise<string | null> {
  try {
    return await getReceiptUrl(receiptId, actorId);
  } catch (e) {
    console.error("receipt signed url failed", receiptId, e);
    return null;
  }
}
