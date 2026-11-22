import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import type { StoreProfile } from "@/db/schema";
import { contentPageHref, type LegalDoc } from "@/features/content/pages";
import { Link } from "@/i18n/navigation";
import { cn } from "@/utils/cn";
import { formatPhone } from "@/utils/format";
import { waLink } from "@/utils/whatsapp";

/** الصفحات القانونية بالترتيب واسم قصير للفوتر (العنوان الكامل بالصفحة نفسها) */
const LEGAL_LINKS = [
  { slug: "privacy", key: "privacy" },
  { slug: "returns", key: "returns" },
  { slug: "distance-sales", key: "distanceSales" },
  { slug: "kvkk", key: "kvkk" },
] as const satisfies readonly { slug: LegalDoc; key: string }[];

/** صفحة منشورة (`listPublishedPages`) — الموقوفة والمسودات مش هون */
export type FooterPage = { slug: string; isLegal: boolean; title: string };

const LINK = "text-link underline underline-offset-4 hover:text-link-hover";

const SOCIAL = ["instagram", "facebook", "tiktok"] as const;

/**
 * فوتر المتجر من `store_profile` (getStoreProfile) — DESIGN.md §4.
 * كل حقل فاضي ما بينعرض: القيم الحقيقية بيدخلها المالك من الإعدادات، ما في قيم مخترعة.
 */
export function SiteFooter({
  profile,
  pages,
  locale,
}: {
  profile: StoreProfile;
  pages: FooterPage[];
  locale: string;
}) {
  const t = useTranslations("site.footer");
  const local = (text: { ar: string; tr?: string; en?: string }) =>
    text[locale as keyof typeof text] || text.ar;

  const address = local(profile.address);
  const hours = local(profile.workingHours);
  const footerText = local(profile.footerText);
  const storeName = local(profile.name) || t("storeFallback");
  const socials = SOCIAL.filter((key) => profile.social[key]);
  // القانونية المنشورة بترتيبها الثابت، بعدين صفحات المالك بعناوينها
  const published = new Set(pages.filter((p) => p.isLegal).map((p) => p.slug));
  const links = [
    ...LEGAL_LINKS.filter((l) => published.has(l.slug)).map((l) => ({
      id: l.slug,
      label: t(l.key),
      href: contentPageHref({ slug: l.slug, isLegal: true }),
    })),
    ...pages
      .filter((p) => !p.isLegal)
      .map((p) => ({ id: `page:${p.slug}`, label: p.title, href: contentPageHref(p) })),
  ];
  const hasContact = Boolean(
    profile.phone || profile.whatsapp || profile.email || address || hours,
  );

  return (
    <footer className="mt-10 border-t border-border bg-muted">
      <div className="mx-auto grid max-w-6xl gap-8 px-3 py-8 md:grid-cols-2 md:px-4 lg:grid-cols-4 lg:px-6">
        <section className="flex flex-col gap-2">
          <p className="text-lg leading-snug font-bold text-primary">{storeName}</p>
          <p className="text-sm leading-relaxed text-foreground-soft">
            {footerText || t("tagline")}
          </p>
        </section>

        {hasContact && (
          <FooterSection title={t("contact")}>
            <dl className="flex flex-col gap-2">
              {profile.phone && (
                <FooterItem label={t("phone")}>
                  <a href={`tel:${profile.phone}`} dir="ltr" className={LINK}>
                    {formatPhone(profile.phone)}
                  </a>
                </FooterItem>
              )}
              {profile.whatsapp && (
                <FooterItem label={t("whatsapp")}>
                  <a
                    href={waLink(profile.whatsapp)}
                    dir="ltr"
                    target="_blank"
                    rel="noopener noreferrer"
                    className={LINK}
                  >
                    {formatPhone(profile.whatsapp)}
                  </a>
                </FooterItem>
              )}
              {profile.email && (
                <FooterItem label={t("email")}>
                  <a href={`mailto:${profile.email}`} dir="ltr" className={LINK}>
                    {profile.email}
                  </a>
                </FooterItem>
              )}
              {address && (
                <FooterItem label={t("address")}>
                  {/* عنوان تركي (Mahalle, Sokak) داخل نص عربي */}
                  <span dir="auto">{address}</span>
                  {profile.mapUrl && (
                    <>
                      {" "}
                      <a
                        href={profile.mapUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={LINK}
                      >
                        {t("map")}
                      </a>
                    </>
                  )}
                </FooterItem>
              )}
              {hours && <FooterItem label={t("hours")}>{hours}</FooterItem>}
            </dl>
          </FooterSection>
        )}

        {links.length > 0 && (
          <FooterSection title={t("policies")}>
            <ul className="flex flex-col">
              {links.map((link) => (
                <li key={link.id}>
                  <Link href={link.href} className={cn(LINK, "inline-flex min-h-11 items-center")}>
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </FooterSection>
        )}

        {socials.length > 0 && (
          <FooterSection title={t("follow")}>
            <ul className="flex flex-wrap gap-x-4">
              {socials.map((key) => (
                <li key={key}>
                  <a
                    href={profile.social[key]}
                    target="_blank"
                    rel="noopener noreferrer"
                    dir="ltr"
                    className={cn(LINK, "inline-flex min-h-11 items-center")}
                  >
                    {t(key)}
                  </a>
                </li>
              ))}
            </ul>
          </FooterSection>
        )}
      </div>

      <div className="border-t border-border">
        <div className="mx-auto flex max-w-6xl flex-col gap-1 px-3 py-4 text-caption text-muted-foreground md:px-4 lg:px-6">
          <p>{t("paymentNote")}</p>
        </div>
      </div>
    </footer>
  );
}

function FooterSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-base leading-snug font-bold">{title}</h2>
      {children}
    </section>
  );
}

function FooterItem({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col">
      <dt className="text-caption text-muted-foreground">{label}</dt>
      <dd className="leading-relaxed">{children}</dd>
    </div>
  );
}
