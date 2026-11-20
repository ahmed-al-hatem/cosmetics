import "server-only";
import { and, asc, desc, eq, max } from "drizzle-orm";
import { db } from "@/db";
import {
  bankAccounts,
  exchangeRates,
  productTranslations,
  products,
  sessions,
  users,
  type StoreSettings,
} from "@/db/schema";
import { serverEnv } from "@/config/env";
import { getCategoryTree } from "@/features/catalog/server/queries";
import { isEmailConfigured } from "@/lib/email";
import { publicUrl } from "@/lib/storage";
import { getSettings } from "./settings";

export type AdminBankAccount = typeof bankAccounts.$inferSelect;

export type AdminAccount = {
  id: string;
  name: string;
  email: string;
  banned: boolean;
  /** آخر جلسة انفتحت (null = ما في جلسة محفوظة — تسجيل الخروج بيحذفها) */
  lastSignInAt: Date | null;
};

export type SettingsPageData = {
  settings: StoreSettings;
  rate: { value: string; createdAt: Date; byName: string | null } | null;
  bankAccounts: AdminBankAccount[];
  admins: AdminAccount[];
  /** أهداف بانر الرئيسية: التصنيفات الفعّالة (مع الأب) والمنتجات المنشورة */
  bannerTargets: {
    categories: { id: number; name: string }[];
    products: { id: number; name: string }[];
  };
  /** رابط صورة البانر المحفوظة (للمعاينة) */
  bannerImageUrl: string | null;
  telegramConfigured: boolean;
  emailConfigured: boolean;
};

/** صفحة الإعدادات — ƒ (الحماية بالـ layout) */
export async function loadSettingsPage(): Promise<SettingsPageData> {
  const [settings, rateRows, accounts, admins, tree, productRows] = await Promise.all([
    getSettings(),
    db
      .select({
        value: exchangeRates.usdToTry,
        createdAt: exchangeRates.createdAt,
        byName: users.name,
      })
      .from(exchangeRates)
      .leftJoin(users, eq(users.id, exchangeRates.createdBy))
      .orderBy(desc(exchangeRates.createdAt), desc(exchangeRates.id))
      .limit(1),
    db.select().from(bankAccounts).orderBy(asc(bankAccounts.sortOrder), asc(bankAccounts.id)),
    db
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        banned: users.banned,
        lastSignInAt: max(sessions.createdAt),
      })
      .from(users)
      .leftJoin(sessions, eq(sessions.userId, users.id))
      .where(eq(users.role, "admin"))
      .groupBy(users.id)
      .orderBy(asc(users.createdAt)),
    getCategoryTree("ar"),
    db
      .select({ id: products.id, name: productTranslations.name })
      .from(products)
      .innerJoin(
        productTranslations,
        and(eq(productTranslations.productId, products.id), eq(productTranslations.locale, "ar")),
      )
      .where(eq(products.status, "active"))
      .orderBy(asc(productTranslations.name)),
  ]);

  // دمج store_whatsapp القديم: واتساب الملف فاضي ← الفورم بيبدأ بالقيمة القديمة (الحفظ بيحذف المفتاح)
  const legacy = (settings as Record<string, unknown>).store_whatsapp;
  if (!settings.store_profile.whatsapp && typeof legacy === "string") {
    settings.store_profile = { ...settings.store_profile, whatsapp: legacy };
  }

  return {
    settings,
    rate: rateRows[0] ?? null,
    bankAccounts: accounts,
    admins: admins.map((a) => ({ ...a, banned: a.banned ?? false })),
    bannerTargets: {
      categories: tree.flatMap((root) => [
        { id: root.id, name: root.name },
        ...root.children.map((c) => ({ id: c.id, name: `${root.name} › ${c.name}` })),
      ]),
      products: productRows,
    },
    bannerImageUrl: settings.home_banner.imageKey ? publicUrl(settings.home_banner.imageKey) : null,
    telegramConfigured: Boolean(serverEnv.TELEGRAM_BOT_TOKEN),
    emailConfigured: isEmailConfigured(),
  };
}
