import type { ComponentType, ReactNode } from "react";
import { ClockIcon, MailIcon, MapPinIcon, PhoneIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import type { StoreProfile } from "@/db/schema";
import { contentPageHref, type LegalDoc } from "@/features/content/pages";
import { Link } from "@/i18n/navigation";
import { cn } from "@/utils/cn";
import { formatPhone } from "@/utils/format";
import { waLink } from "@/utils/whatsapp";
import { FacebookIcon, InstagramIcon, TiktokIcon, WhatsappIcon } from "./brand-icons";

/** الصفحات القانونية بالترتيب واسم قصير للفوتر (العنوان الكامل بالصفحة نفسها) */
const LEGAL_LINKS = [
  { slug: "privacy", key: "privacy" },
  { slug: "returns", key: "returns" },
  { slug: "distance-sales", key: "distanceSales" },
  { slug: "kvkk", key: "kvkk" },
] as const satisfies readonly { slug: LegalDoc; key: string }[];

/** صفحة منشورة (`listPublishedPages`) — الموقوفة والمسودات مش هون */
export type FooterPage = { slug: string; isLegal: boolean; title: string };

/** روابط الفوتر: نص هادئ بدون أزرق وخط تحت — اللون بيتغير عند المرور فقط */
const QUIET_LINK =
  "text-foreground-soft transition-colors hover:text-primary focus-visible:text-primary focus-visible:outline-none focus-visible:underline underline-offset-4";

const SOCIAL = ["instagram", "facebook", "tiktok"] as const;

const SOCIAL_ICONS = {
  instagram: InstagramIcon,
  facebook: FacebookIcon,
  tiktok: TiktokIcon,
} satisfies Record<(typeof SOCIAL)[number], ComponentType<{ className?: string }>>;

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
            <ul className="flex flex-col gap-1">
              {profile.phone && (
                <ContactRow icon={PhoneIcon} label={t("phone")} href={`tel:${profile.phone}`}>
                  <span dir="ltr">{formatPhone(profile.phone)}</span>
                </ContactRow>
              )}
              {profile.whatsapp && (
                <ContactRow
                  icon={WhatsappIcon}
                  label={t("whatsapp")}
                  href={waLink(profile.whatsapp)}
                  external
                >
                  <span dir="ltr">{formatPhone(profile.whatsapp)}</span>
                </ContactRow>
              )}
              {profile.email && (
                <ContactRow icon={MailIcon} label={t("email")} href={`mailto:${profile.email}`}>
                  <span dir="ltr" className="break-all">
                    {profile.email}
                  </span>
                </ContactRow>
              )}
              {address && (
                <ContactRow
                  icon={MapPinIcon}
                  label={t("address")}
                  href={profile.mapUrl || undefined}
                  external
                >
                  {/* عنوان تركي (Mahalle, Sokak) داخل نص عربي */}
                  <span dir="auto">{address}</span>
                </ContactRow>
              )}
              {hours && (
                <ContactRow icon={ClockIcon} label={t("hours")}>
                  {hours}
                </ContactRow>
              )}
            </ul>
          </FooterSection>
        )}

        {links.length > 0 && (
          <FooterSection title={t("policies")}>
            <ul className="flex flex-col">
              {links.map((link) => (
                <li key={link.id}>
                  <Link
                    href={link.href}
                    className={cn(QUIET_LINK, "inline-flex min-h-11 items-center")}
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </FooterSection>
        )}

        {socials.length > 0 && (
          <FooterSection title={t("follow")}>
            <ul className="flex flex-wrap gap-2">
              {socials.map((key) => {
                const Icon = SOCIAL_ICONS[key];
                return (
                  <li key={key}>
                    <a
                      href={profile.social[key]}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={t(key)}
                      title={t(key)}
                      className="inline-flex size-11 items-center justify-center rounded-full border border-border bg-background text-foreground-soft transition-colors hover:border-primary hover:bg-primary hover:text-primary-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                    >
                      <Icon className="size-5" />
                    </a>
                  </li>
                );
              })}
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

/** سطر تواصل: أيقونة + قيمة؛ رابط (هاتف/واتساب/بريد/خريطة) بدون شكل رابط افتراضي */
function ContactRow({
  icon: Icon,
  label,
  href,
  external,
  children,
}: {
  icon: ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
  label: string;
  href?: string;
  external?: boolean;
  children: ReactNode;
}) {
  const body = (
    <>
      <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-background text-primary">
        <Icon className="size-4" aria-hidden />
      </span>
      <span className="sr-only">{label}: </span>
      <span className="min-w-0 leading-relaxed">{children}</span>
    </>
  );
  const row = "flex min-h-11 items-center gap-3 text-sm";
  return (
    <li>
      {href ? (
        <a
          href={href}
          {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
          className={cn(row, QUIET_LINK)}
        >
          {body}
        </a>
      ) : (
        <div className={cn(row, "text-foreground-soft")}>{body}</div>
      )}
    </li>
  );
}
