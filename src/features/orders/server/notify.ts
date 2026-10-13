import "server-only";
import { sendTelegram } from "@/lib/telegram";
import { formatTry } from "@/utils/money";
import type { OrderSummary } from "@/features/orders/server/create-order";

const METHOD_LABEL: Record<OrderSummary["paymentMethod"], string> = {
  bank_transfer: "🏦 حوالة بنكية",
  whatsapp: "💬 واتساب",
  cod: "📦 عند الاستلام",
};

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export async function notifyNewOrder(o: OrderSummary) {
  const items = o.items
    .map((i) => `• ${esc(i.name)}${i.label ? ` (${esc(i.label)})` : ""} × ${i.quantity}`)
    .join("\n");

  const due = o.paymentDueAt
    ? `\n⏳ المهلة: ${o.paymentDueAt.toLocaleString("ar-u-nu-latn", { timeZone: "Europe/Istanbul" })}`
    : "";

  const text = [
    `🛒 <b>طلب جديد #${o.orderNumber}</b>`,
    "",
    `👤 ${esc(o.customerName)}`,
    `📞 ${esc(o.customerPhone)}`,
    `📍 ${esc(o.provinceName)}`,
    "",
    items,
    "",
    `💰 <b>${formatTry(o.totalTry)}</b>`,
    `${METHOD_LABEL[o.paymentMethod]}${due}`,
  ].join("\n");

  await sendTelegram(text, `${process.env.NEXT_PUBLIC_SITE_URL}/admin/orders/${o.orderId}`);
}

export async function notifyReceiptUploaded(r: {
  orderId: string;
  orderNumber: number;
  customerName: string;
  totalTry: number;
}) {
  const text = [
    `🧾 <b>إشعار حوالة — طلب #${r.orderNumber}</b>`,
    "",
    `👤 ${esc(r.customerName)}`,
    `💰 <b>${formatTry(r.totalTry)}</b>`,
    "",
    "بانتظار المراجعة",
  ].join("\n");

  await sendTelegram(text, `${process.env.NEXT_PUBLIC_SITE_URL}/admin/orders/${r.orderId}`);
}
