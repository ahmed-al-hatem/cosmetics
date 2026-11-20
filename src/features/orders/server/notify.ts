import "server-only";
import { clientEnv } from "@/config/env";
import { sendTelegram } from "@/lib/telegram";
import { getSettings } from "@/features/settings/server/settings";
import { formatDateTime, formatTry } from "@/utils/format";
import type { TelegramEvents } from "@/db/schema";
import type { OrderSummary } from "@/features/orders/server/create-order";

const METHOD_LABEL: Record<OrderSummary["paymentMethod"], string> = {
  bank_transfer: "🏦 حوالة بنكية",
  whatsapp: "💬 واتساب",
  cod: "📦 عند الاستلام",
};

/** `event` مطفي من لوحة الإعدادات ← ما بينبعت. صف قديم بدون `events` = الكل مفعّل */
async function send(event: keyof TelegramEvents, text: string, buttonUrl: string) {
  const { telegram } = await getSettings();
  if (telegram.events?.[event] === false) return;
  await sendTelegram(telegram.chatId, text, buttonUrl);
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export async function notifyNewOrder(o: OrderSummary) {
  const items = o.items
    .map((i) => `• ${esc(i.name)}${i.label ? ` (${esc(i.label)})` : ""} × ${i.quantity}`)
    .join("\n");

  const due = o.paymentDueAt ? `\n⏳ المهلة: ${formatDateTime(o.paymentDueAt)}` : "";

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

  await send("newOrder", text, `${clientEnv.NEXT_PUBLIC_SITE_URL}/admin/orders/${o.orderNumber}`);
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

  await send("receipt", text, `${clientEnv.NEXT_PUBLIC_SITE_URL}/admin/orders/${r.orderNumber}`);
}
