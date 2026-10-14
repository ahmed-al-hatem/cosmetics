import type { routing } from "./routing";
import type messages from "../../messages/ar.json";

// مفاتيح الترجمة واللغات typed: مفتاح غلط بـ t("...") بيفشّل typecheck
declare module "next-intl" {
  interface AppConfig {
    Locale: (typeof routing.locales)[number];
    Messages: typeof messages;
  }
}
