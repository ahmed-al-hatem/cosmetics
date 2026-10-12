import "server-only";
import { getSettings } from "@/lib/settings";
import { formatTry } from "@/lib/money";
import type { OrderSummary } from "@/server/orders/create-order";

const METHOD_LABEL: Record<OrderSummary["paymentMethod"], string> = {
  bank_transfer: "🏦 حوالة بنكية",
  whatsapp: "💬 واتساب",
  cod: "📦 عند الاستلام",
};

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

async function sendTelegram(text: string, buttonUrl?: string) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const { telegram } = await getSettings();
  if (!token || !telegram.chatId) return;

  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: telegram.chatId,
      text,
      parse_mode: "HTML",
      disable_web_page_preview: true,
      reply_markup: buttonUrl
        ? { inline_keyboard: [[{ text: "فتح الطلب باللوحة", url: buttonUrl }]] }
        : undefined,
    }),
  });
  if (!res.ok) throw new Error(`Telegram ${res.status}: ${await res.text()}`);
}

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
