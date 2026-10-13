import "server-only";
import { serverEnv } from "@/config/env";

export async function sendTelegram(
  chatId: string | null | undefined,
  text: string,
  buttonUrl?: string,
) {
  const token = serverEnv.TELEGRAM_BOT_TOKEN;
  if (!token || !chatId) return;

  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: chatId,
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
