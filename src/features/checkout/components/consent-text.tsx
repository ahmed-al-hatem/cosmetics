import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { LEGAL_PATHNAMES } from "@/features/content/pages";
import { Link } from "@/i18n/navigation";

const LINK = "text-link underline underline-offset-4 hover:text-link-hover";

/**
 * نص موافقة الـ checkout (`acceptTerms` + `acceptKvkk` بـ `checkoutSchema`) مع روابط الصفحات
 * القانونية الصحيحة: عقد البيع عن بعد (فيه نموذج المعلومات المسبقة) و KVKK.
 * الصفحتين ما بيتوقفوا ولا بينحذفوا من اللوحة (`CONSENT_DOCS`). الروابط بتفتح بتبويب جديد حتى ما يضيع اللي كتبه الزبون بالفورم. الـ checkbox بجلسة 7.2.
 */
export function ConsentText() {
  const t = useTranslations("checkout");
  const link = (href: (typeof LEGAL_PATHNAMES)[keyof typeof LEGAL_PATHNAMES]) =>
    function LegalLink(chunks: ReactNode) {
      return (
        <Link href={href} target="_blank" rel="noopener" className={LINK}>
          {chunks}
        </Link>
      );
    };

  return t.rich("consent", {
    distanceSales: link(LEGAL_PATHNAMES["distance-sales"]),
    kvkk: link(LEGAL_PATHNAMES.kvkk),
  });
}
