import { formatTry } from "@/utils/format";

/** رابط wa.me برسالة جاهزة. الرقم بأي صيغة → أرقام فقط */
export function waLink(phone: string, text?: string): string {
  const digits = phone.replace(/\D/g, "");
  return text
    ? `https://wa.me/${digits}?text=${encodeURIComponent(text)}`
    : `https://wa.me/${digits}`;
}

export function buildOrderWhatsAppMessage(order: {
  orderNumber: number;
  items: { name: string; label: string | null; quantity: number }[];
  totalTry: number;
  trackingUrl: string;
}): string {
  const lines = order.items.map(
    (i) => `• ${i.name}${i.label ? ` (${i.label})` : ""} × ${i.quantity}`,
  );
  return [
    `مرحباً، بدي أكمّل طلبي رقم #${order.orderNumber}`,
    "",
    ...lines,
    "",
    `المجموع: ${formatTry(order.totalTry)}`,
    `رابط الطلب: ${order.trackingUrl}`,
  ].join("\n");
}
