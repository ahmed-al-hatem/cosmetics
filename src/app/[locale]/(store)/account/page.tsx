import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AccountPage } from "@/features/account/components/account-page";
import { listAccountOrders, listAddresses } from "@/features/account/server/account";
import { requireUserPage } from "@/features/auth/server/guard";
import { getCheckoutOptions } from "@/features/checkout/server/checkout-page";
import { initLocale } from "@/i18n/locale";

/**
 * حساب الزبون: `/account` (ASCII، noindex). ƒ — لكل زبون بياناته (الجلسة من الكوكي).
 * بدون جلسة ← /login?next=/account. الطلبات والعناوين مقيّدة بـ user.id من الجلسة.
 */
type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  await initLocale(params);
  const t = await getTranslations("account");
  return { title: t("metaTitle"), robots: { index: false, follow: false } };
}

export default async function AccountRoute({ params }: Props) {
  await initLocale(params);
  const user = await requireUserPage("/account");
  const [orders, addresses, options] = await Promise.all([
    listAccountOrders(user.id),
    listAddresses(user.id),
    getCheckoutOptions(),
  ]);
  return (
    <AccountPage user={user} orders={orders} addresses={addresses} provinces={options.provinces} />
  );
}
