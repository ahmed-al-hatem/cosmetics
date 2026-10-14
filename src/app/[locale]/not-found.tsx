import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";

export default function NotFound() {
  const t = useTranslations("notFoundPage");

  return (
    <main className="flex flex-col items-start gap-3 p-4">
      <h1 className="text-2xl leading-snug font-bold">{t("title")}</h1>
      <p className="leading-relaxed text-muted-foreground">{t("description")}</p>
      <Link href="/" className="inline-flex min-h-11 items-center underline">
        {t("backHome")}
      </Link>
    </main>
  );
}
