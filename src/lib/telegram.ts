import "server-only";
import { getSettings } from "@/features/settings/server/settings";

export async function sendTelegram(text: string, buttonUrl?: string) {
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
