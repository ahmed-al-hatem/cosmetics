/**
 * متجر الكوزمتيك — Database Schema (Drizzle ORM + PostgreSQL)
 * ------------------------------------------------------------
 * قواعد أساسية:
 *  - أسعار الأدمن بالدولار تُخزَّن كـ "سنت" (integer) لتجنب أخطاء الكسور.
 *  - أسعار الليرة أعداد صحيحة دائماً (تقريب للأعلى ceil).
 *  - الطلب يحفظ نسخة (snapshot) من الأسعار وسعر الصرف والعنوان لحظة إنشائه.
 *  - المخزون: stockOnHand = الموجود فعلياً بالمحل، stockReserved = محجوز لطلبات لم تُشحن.
 *    المتاح للبيع = stockOnHand - stockReserved
 */

import { sql } from "drizzle-orm";
import {
  pgTable,
  pgEnum,
  text,
  integer,
  bigint,
  smallint,
  boolean,
  numeric,
  timestamp,
  jsonb,
  uuid,
  date,
  primaryKey,
  uniqueIndex,
  index,
  check,
} from "drizzle-orm/pg-core";

/* ───────────────────────── Helpers ───────────────────────── */

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};

/** نص متعدد اللغات: العربي إلزامي، والتركي والإنجليزي جاهزين للمستقبل */
export type LocalizedText = { ar: string; tr?: string; en?: string };

/* ───────────────────────── Enums ───────────────────────── */

export const localeEnum = pgEnum("locale", ["ar", "tr", "en"]);

export const userRoleEnum = pgEnum("user_role", ["customer", "admin"]);

export const productStatusEnum = pgEnum("product_status", ["draft", "active", "archived"]);

export const orderStatusEnum = pgEnum("order_status", [
  "awaiting_payment", // بانتظار الدفع
  "new", //             جديد
  "processing", //      قيد التجهيز
  "shipped", //         مع المندوب
  "delivered", //       تم التسليم
  "cancelled", //       ملغي
  "returned", //        مرتجع
]);

export const paymentMethodEnum = pgEnum("payment_method", [
  "bank_transfer", // حوالة بنكية
  "whatsapp", //      إكمال عبر واتساب
  "cod", //           الدفع عند الاستلام
]);

export const paymentStatusEnum = pgEnum("payment_status", [
  "pending", //       لم يُدفع / لم يُرفع إشعار
  "submitted", //     تم رفع إشعار، بانتظار المراجعة
  "verified", //      تم التأكيد
  "rejected", //      رُفض الإشعار (يقدر العميل يرفع غيره)
  "collect_on_delivery", // COD
]);

export const receiptReviewEnum = pgEnum("receipt_review", ["pending", "approved", "rejected"]);

export const relationTypeEnum = pgEnum("relation_type", ["related", "used_with"]);

export const stockMovementTypeEnum = pgEnum("stock_movement_type", [
  "restock", //          توريد
  "store_sale", //       بيع بالمحل
  "count_adjustment", // جرد
  "damaged", //          تالف
  "expired", //          منتهي الصلاحية
  "order_reserved", //   حجز لطلب
  "order_released", //   فك حجز (إلغاء قبل الشحن)
  "order_shipped", //    خروج فعلي من المحل
  "order_returned", //   مرتجع
]);

/** صفحات المحتوى: مسودة (ما انشرت أبداً) / منشورة / موقوفة (404) */
export const contentPageStatusEnum = pgEnum("content_page_status", [
  "draft",
  "published",
  "disabled",
]);

export const shippingModeEnum = pgEnum("shipping_mode", ["table", "flat"]);

/* ═════════════════════════ المستخدمين ═════════════════════════
 * جداول Better Auth معرّفة هنا يدوياً حتى يكون schema.ts مصدر الحقيقة الوحيد.
 * role يديره Admin plugin، و phone حقل إضافي (additionalFields) بـ src/lib/auth.ts
 */
export const users = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  role: userRoleEnum("role").notNull().default("customer"),
  phone: text("phone"), // E.164 مثل +905xxxxxxxxx
  // حقول Admin plugin
  banned: boolean("banned").default(false),
  banReason: text("ban_reason"),
  banExpires: timestamp("ban_expires", { withTimezone: true }),
  ...timestamps,
});

/* جداول Better Auth الأساسية — مطابقة لمخرجات CLI.
 * بعد أي ترقية لـ Better Auth: npx @better-auth/cli generate وقارن. */
export const sessions = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    token: text("token").notNull().unique(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    impersonatedBy: text("impersonated_by"),
    ...timestamps,
  },
  (t) => [index("session_user_idx").on(t.userId)],
);

export const accounts = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
    scope: text("scope"),
    password: text("password"),
    ...timestamps,
  },
  (t) => [index("account_user_idx").on(t.userId)],
);

export const verifications = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  ...timestamps,
});

/** rate limit تبع Better Auth (storage: "database"، lib/auth.ts). key = "<ip>|<path>"،
 *  lastRequest بالـ ms. Better Auth بيحذف الصفوف القديمة لحاله */
export const rateLimits = pgTable("rate_limit", {
  id: text("id").primaryKey(),
  key: text("key").notNull().unique(),
  count: integer("count").notNull(),
  lastRequest: bigint("last_request", { mode: "number" }).notNull(),
});

/* ═════════════════════════ الجغرافيا والشحن ═════════════════════════ */

/** مجموعات ولايات لتسعير الشحن (مثلاً: إسطنبول، مرمرة، باقي تركيا) */
export const shippingZones = pgTable("shipping_zones", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  name: text("name").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
});

/** 81 ولاية — المعرّف = رقم لوحة السيارات (01 أضنة … 34 إسطنبول … 81 دوزجه) */
export const provinces = pgTable(
  "provinces",
  {
    id: smallint("id").primaryKey(),
    name: text("name").notNull(), // Türkçe: İstanbul
    nameAr: text("name_ar"), //       إسطنبول
    shippingZoneId: integer("shipping_zone_id").references(() => shippingZones.id),
  },
  (t) => [index("provinces_zone_idx").on(t.shippingZoneId)],
);

export const districts = pgTable(
  "districts",
  {
    id: integer("id").primaryKey(),
    provinceId: smallint("province_id")
      .notNull()
      .references(() => provinces.id),
    name: text("name").notNull(), // Fatih
  },
  (t) => [index("districts_province_idx").on(t.provinceId)],
);

/** جدول الأسعار: شريحة Desi × مجموعة ولايات (بالدولار، يتحول لليرة بسعر الصرف) */
export const shippingRates = pgTable(
  "shipping_rates",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    zoneId: integer("zone_id")
      .notNull()
      .references(() => shippingZones.id, { onDelete: "cascade" }),
    desiMin: numeric("desi_min", { precision: 6, scale: 2 }).notNull(),
    desiMax: numeric("desi_max", { precision: 6, scale: 2 }), // null = بلا حد أعلى
    priceUsdCents: integer("price_usd_cents").notNull(),
  },
  (t) => [index("shipping_rates_zone_idx").on(t.zoneId)],
);

/* ═════════════════════════ الكتالوج ═════════════════════════ */

export const brands = pgTable("brands", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  /** الاسم اللاتيني كما على العبوة (La Roche-Posay) — منه الـ slug، واحد لكل اللغات */
  name: text("name").notNull(),
  /** الاسم بالعربي (لاروش بوزيه) — اختياري: بعنوان صفحة الماركة وبـ `search_text` منتجاتها */
  nameAr: text("name_ar"),
  slug: text("slug").notNull().unique(),
  logoKey: text("logo_key"),
  ...timestamps,
});

/** تصنيفات بمستويين: parentId = null → مستوى أول */
export const categories = pgTable(
  "categories",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    parentId: integer("parent_id").references((): any => categories.id, {
      onDelete: "restrict",
    }),
    imageKey: text("image_key"),
    sortOrder: integer("sort_order").notNull().default(0),
    isActive: boolean("is_active").notNull().default(true),
    ...timestamps,
  },
  (t) => [index("categories_parent_idx").on(t.parentId)],
  // ملاحظة: منع المستوى الثالث يتم بالكود (parent يجب أن يكون parentId = null)
);

export const categoryTranslations = pgTable(
  "category_translations",
  {
    categoryId: integer("category_id")
      .notNull()
      .references(() => categories.id, { onDelete: "cascade" }),
    locale: localeEnum("locale").notNull(),
    name: text("name").notNull(),
    slug: text("slug").notNull(), // عناية-بالبشرة
    description: text("description"),
    metaTitle: text("meta_title"),
    metaDescription: text("meta_description"),
  },
  (t) => [
    primaryKey({ columns: [t.categoryId, t.locale] }),
    uniqueIndex("category_tr_locale_slug_uq").on(t.locale, t.slug),
  ],
);

export const products = pgTable(
  "products",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    /** يمكن ربطه بمستوى أول أو ثاني. صفحة المستوى الأول تعرض منتجاته + منتجات أبنائه */
    categoryId: integer("category_id")
      .notNull()
      .references(() => categories.id, { onDelete: "restrict" }),
    brandId: integer("brand_id").references(() => brands.id, { onDelete: "set null" }),
    status: productStatusEnum("status").notNull().default("draft"),
    hasVariants: boolean("has_variants").notNull().default(false),

    // المميز: يدوي من الأدمن + ترتيب
    isFeatured: boolean("is_featured").notNull().default(false),
    featuredSort: integer("featured_sort").notNull().default(0),
    // الأكثر طلباً: يُحدَّث تلقائياً عند تسليم الطلب
    salesCount: integer("sales_count").notNull().default(0),

    // الشحن (اختياري): إذا فارغ يُستخدم desi افتراضي من الإعدادات
    weightGrams: integer("weight_grams"),
    desi: numeric("desi", { precision: 6, scale: 2 }),

    ...timestamps,
  },
  (t) => [
    index("products_category_idx").on(t.categoryId),
    index("products_brand_idx").on(t.brandId),
    index("products_status_idx").on(t.status),
    index("products_featured_idx").on(t.isFeatured, t.featuredSort),
    index("products_sales_idx").on(t.salesCount),
  ],
);

export const productTranslations = pgTable(
  "product_translations",
  {
    productId: integer("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    locale: localeEnum("locale").notNull(),
    name: text("name").notNull(),
    slug: text("slug").notNull(), // سيروم-فيتامين-سي
    description: text("description"),
    usage: text("usage"), // طريقة الاستخدام — اختياري
    ingredients: text("ingredients"), // المكونات كما على الملصق — اختياري
    warnings: text("warnings"), // اختياري
    metaTitle: text("meta_title"), //       null → يتولد تلقائياً من الاسم
    metaDescription: text("meta_description"), // null → أول 155 حرف من الوصف
    /** نسخة مطبّعة للبحث: أ/إ/آ→ا، ة→ه، ى→ي، بدون تشكيل + اسم الماركة */
    searchText: text("search_text").notNull().default(""),
  },
  (t) => [
    primaryKey({ columns: [t.productId, t.locale] }),
    uniqueIndex("product_tr_locale_slug_uq").on(t.locale, t.slug),
    // يتطلب: CREATE EXTENSION IF NOT EXISTS pg_trgm;
    index("product_tr_search_trgm_idx").using("gin", sql`${t.searchText} gin_trgm_ops`),
  ],
);

/** كل منتج إله متغير واحد على الأقل. بدون متغيرات = متغير افتراضي مخفي (isDefault) */
export const productVariants = pgTable(
  "product_variants",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    productId: integer("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    isDefault: boolean("is_default").notNull().default(false),
    /** مثل {ar:"50 مل"} أو {ar:"عاجي 01"} — null للمتغير الافتراضي */
    optionLabel: jsonb("option_label").$type<LocalizedText>(),
    sku: text("sku").unique(),
    barcode: text("barcode"),

    priceUsdCents: integer("price_usd_cents").notNull(),
    compareAtPriceUsdCents: integer("compare_at_price_usd_cents"), // السعر قبل الخصم

    stockOnHand: integer("stock_on_hand").notNull().default(0),
    stockReserved: integer("stock_reserved").notNull().default(0),
    lowStockThreshold: integer("low_stock_threshold"), // null → الافتراضي من الإعدادات

    sortOrder: integer("sort_order").notNull().default(0),
    isActive: boolean("is_active").notNull().default(true),
    ...timestamps,
  },
  (t) => [
    index("variants_product_idx").on(t.productId),
    index("variants_barcode_idx").on(t.barcode),
    uniqueIndex("variants_one_default_per_product")
      .on(t.productId)
      .where(sql`${t.isDefault} = true`),
    check("stock_on_hand_non_negative", sql`${t.stockOnHand} >= 0`),
    check(
      "stock_reserved_valid",
      sql`${t.stockReserved} >= 0 AND ${t.stockReserved} <= ${t.stockOnHand}`,
    ),
    check("price_positive", sql`${t.priceUsdCents} > 0`),
    check(
      "compare_price_higher",
      sql`${t.compareAtPriceUsdCents} IS NULL OR ${t.compareAtPriceUsdCents} > ${t.priceUsdCents}`,
    ),
  ],
);

export const productImages = pgTable(
  "product_images",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    productId: integer("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    variantId: integer("variant_id").references(() => productVariants.id, {
      onDelete: "set null",
    }), // صورة خاصة بدرجة لون مثلاً
    storageKey: text("storage_key").notNull(), // R2 public bucket
    alt: jsonb("alt").$type<LocalizedText>(),
    width: integer("width"),
    height: integer("height"),
    sortOrder: integer("sort_order").notNull().default(0), // 0 = الصورة الرئيسية
  },
  (t) => [
    index("images_product_idx").on(t.productId, t.sortOrder),
    index("images_variant_idx").on(t.variantId),
  ],
);

/** منتجات ذات صلة / يُستخدم مع */
export const productRelations = pgTable(
  "product_relations",
  {
    productId: integer("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    relatedProductId: integer("related_product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    type: relationTypeEnum("type").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
  },
  (t) => [
    primaryKey({ columns: [t.productId, t.relatedProductId, t.type] }),
    index("product_relations_related_idx").on(t.relatedProductId),
    check("no_self_relation", sql`${t.productId} <> ${t.relatedProductId}`),
  ],
);

/* ═════════════════════════ المخزون ═════════════════════════ */

/**
 * دفعات بتاريخ انتهاء (اختياري، للوحة التحكم فقط).
 * لا تدخل بحساب الكمية — الكمية الرسمية على المتغير.
 * الأدمن يعلّم الدفعة "منتهية" (isDepleted) لما تخلص.
 */
export const stockBatches = pgTable(
  "stock_batches",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    variantId: integer("variant_id")
      .notNull()
      .references(() => productVariants.id, { onDelete: "cascade" }),
    lotNumber: text("lot_number"),
    quantity: integer("quantity").notNull(),
    expiryDate: date("expiry_date"),
    receivedAt: date("received_at").notNull().defaultNow(),
    isDepleted: boolean("is_depleted").notNull().default(false),
    notes: text("notes"),
    createdBy: text("created_by").references(() => users.id),
    ...timestamps,
  },
  (t) => [
    index("batches_variant_idx").on(t.variantId),
    index("batches_created_by_idx").on(t.createdBy),
    index("batches_expiry_idx")
      .on(t.expiryDate)
      .where(sql`${t.isDepleted} = false AND ${t.expiryDate} IS NOT NULL`),
  ],
);

/** سجل كل حركة مخزون — لا يُعدَّل ولا يُحذف (append-only) */
export const stockMovements = pgTable(
  "stock_movements",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    variantId: integer("variant_id")
      .notNull()
      .references(() => productVariants.id, { onDelete: "restrict" }),
    type: stockMovementTypeEnum("type").notNull(),
    /** تغيّر الموجود الفعلي (+ دخول / - خروج) */
    onHandDelta: integer("on_hand_delta").notNull().default(0),
    /** تغيّر المحجوز */
    reservedDelta: integer("reserved_delta").notNull().default(0),
    onHandAfter: integer("on_hand_after").notNull(),
    reservedAfter: integer("reserved_after").notNull(),
    orderId: uuid("order_id").references(() => orders.id, { onDelete: "set null" }),
    batchId: integer("batch_id").references(() => stockBatches.id, { onDelete: "set null" }),
    note: text("note"),
    createdBy: text("created_by").references(() => users.id), // null = النظام
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("movements_variant_idx").on(t.variantId, t.createdAt),
    index("movements_order_idx").on(t.orderId),
    index("movements_batch_idx").on(t.batchId),
    index("movements_created_by_idx").on(t.createdBy),
  ],
);

/* ═════════════════════════ العملاء ═════════════════════════ */

export const customerAddresses = pgTable(
  "customer_addresses",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    label: text("label"), // البيت، الشغل
    fullName: text("full_name").notNull(),
    phone: text("phone").notNull(), // E.164
    provinceId: smallint("province_id")
      .notNull()
      .references(() => provinces.id),
    districtId: integer("district_id")
      .notNull()
      .references(() => districts.id),
    neighborhood: text("neighborhood").notNull(), // Akşemsettin Mah.
    street: text("street").notNull(), //             Fevzipaşa Cad. Halıcılar Sok.
    buildingNo: text("building_no").notNull(), //    No: 45
    apartmentNo: text("apartment_no"), //            Daire: 3
    postalCode: text("postal_code"),
    directions: text("directions"), //               وصف إضافي
    isDefault: boolean("is_default").notNull().default(false),
    ...timestamps,
  },
  (t) => [
    index("addresses_user_idx").on(t.userId),
    index("addresses_province_idx").on(t.provinceId),
    index("addresses_district_idx").on(t.districtId),
    uniqueIndex("addresses_one_default_per_user")
      .on(t.userId)
      .where(sql`${t.isDefault} = true`),
  ],
);

/* ═════════════════════════ الطلبات ═════════════════════════ */

/** نسخة العنوان داخل الطلب — لا تتأثر لو العميل عدّل عنوانه لاحقاً */
export type AddressSnapshot = {
  fullName: string;
  phone: string;
  provinceId: number;
  provinceName: string;
  districtId: number;
  districtName: string;
  neighborhood: string;
  street: string;
  buildingNo: string;
  apartmentNo?: string;
  postalCode?: string;
  directions?: string;
};

export const orders = pgTable(
  "orders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** رقم يظهر للعميل: #10001 */
    orderNumber: integer("order_number")
      .notNull()
      .unique()
      .generatedAlwaysAsIdentity({ startWith: 10001 }),
    /** توكن عشوائي لرابط التتبع بدون تسجيل دخول: /order/<token> */
    trackingToken: text("tracking_token").notNull().unique(),

    userId: text("user_id").references(() => users.id, { onDelete: "set null" }), // null = ضيف

    status: orderStatusEnum("status").notNull(),
    paymentMethod: paymentMethodEnum("payment_method").notNull(),
    paymentStatus: paymentStatusEnum("payment_status").notNull().default("pending"),
    /** مهلة الحجز (حوالة/واتساب): بعدها يُلغى الطلب تلقائياً إذا بقي awaiting_payment.
     *  null = بدون إلغاء تلقائي. الأدمن يقدر يمددها أو يلغيها من صفحة الطلب. */
    paymentDueAt: timestamp("payment_due_at", { withTimezone: true }),
    /** يمنع تكرار الطلب عند الضغط مرتين على "تأكيد" — UUID يولّده المتصفح */
    idempotencyKey: uuid("idempotency_key").unique(),

    // بيانات العميل (نسخة)
    customerName: text("customer_name").notNull(),
    customerPhone: text("customer_phone").notNull(),
    customerEmail: text("customer_email"),
    shippingAddress: jsonb("shipping_address").$type<AddressSnapshot>().notNull(),
    shippingProvinceId: smallint("shipping_province_id")
      .notNull()
      .references(() => provinces.id), // للفلترة والتقارير
    customerNote: text("customer_note"),

    // المبالغ — الليرة أعداد صحيحة، والمرجع هو سعر الصرف المجمّد
    exchangeRate: numeric("exchange_rate", { precision: 12, scale: 4 }).notNull(), // USD→TRY
    subtotalTry: integer("subtotal_try").notNull(),
    shippingTry: integer("shipping_try").notNull(),
    discountTry: integer("discount_try").notNull().default(0),
    totalTry: integer("total_try").notNull(),
    totalUsdCents: integer("total_usd_cents").notNull(), // للمرجعية والتقارير
    totalDesi: numeric("total_desi", { precision: 8, scale: 2 }),

    // الشحن
    carrierName: text("carrier_name"),
    trackingNumber: text("tracking_number"),
    shippedAt: timestamp("shipped_at", { withTimezone: true }),
    deliveredAt: timestamp("delivered_at", { withTimezone: true }),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    cancelReason: text("cancel_reason"),

    // الامتثال (KVKK + عقد البيع عن بعد)
    termsAcceptedAt: timestamp("terms_accepted_at", { withTimezone: true }).notNull(),
    kvkkAcceptedAt: timestamp("kvkk_accepted_at", { withTimezone: true }).notNull(),
    clientIp: text("client_ip"),

    adminNote: text("admin_note"),
    ...timestamps,
  },
  (t) => [
    index("orders_status_idx").on(t.status, t.createdAt),
    index("orders_payment_idx").on(t.paymentMethod, t.paymentStatus),
    index("orders_phone_idx").on(t.customerPhone),
    index("orders_user_idx").on(t.userId),
    index("orders_shipping_province_idx").on(t.shippingProvinceId),
    index("orders_created_idx").on(t.createdAt),
    index("orders_payment_due_idx")
      .on(t.paymentDueAt)
      .where(sql`${t.status} = 'awaiting_payment'`),
    // لا شحن بدون رقم شحنة وشركة
    check(
      "shipped_requires_tracking",
      sql`${t.status} NOT IN ('shipped','delivered') OR (${t.trackingNumber} IS NOT NULL AND ${t.carrierName} IS NOT NULL)`,
    ),
    check(
      "total_consistent",
      sql`${t.totalTry} = ${t.subtotalTry} + ${t.shippingTry} - ${t.discountTry}`,
    ),
  ],
);

export const orderItems = pgTable(
  "order_items",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    variantId: integer("variant_id").references(() => productVariants.id, {
      onDelete: "set null",
    }),
    productId: integer("product_id").references(() => products.id, { onDelete: "set null" }),
    // نسخة وقت الطلب
    productName: text("product_name").notNull(),
    variantLabel: text("variant_label"),
    sku: text("sku"),
    imageKey: text("image_key"),
    quantity: integer("quantity").notNull(),
    unitPriceUsdCents: integer("unit_price_usd_cents").notNull(),
    unitPriceTry: integer("unit_price_try").notNull(),
    lineTotalTry: integer("line_total_try").notNull(),
  },
  (t) => [
    index("order_items_order_idx").on(t.orderId),
    index("order_items_variant_idx").on(t.variantId),
    index("order_items_product_idx").on(t.productId),
    check("quantity_positive", sql`${t.quantity} > 0`),
  ],
);

/** كل تغيير حالة: مين وإيمتى */
export const orderStatusHistory = pgTable(
  "order_status_history",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    fromStatus: orderStatusEnum("from_status"), // null عند الإنشاء
    toStatus: orderStatusEnum("to_status").notNull(),
    changedBy: text("changed_by").references(() => users.id), // null = النظام أو العميل
    source: text("source").notNull().default("admin"), // admin | system | customer
    note: text("note"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("status_history_order_idx").on(t.orderId, t.createdAt),
    index("status_history_changed_by_idx").on(t.changedBy),
  ],
);

/** إشعارات الحوالة — تخزين خاص، تُعرض بروابط موقّعة مؤقتة فقط */
export const paymentReceipts = pgTable(
  "payment_receipts",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    storageKey: text("storage_key").notNull(), // R2 private bucket
    mimeType: text("mime_type").notNull(), //    image/jpeg | image/png | image/webp | application/pdf
    sizeBytes: integer("size_bytes").notNull(),
    review: receiptReviewEnum("review").notNull().default("pending"),
    reviewedBy: text("reviewed_by").references(() => users.id),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    rejectionReason: text("rejection_reason"),
    uploadedAt: timestamp("uploaded_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("receipts_order_idx").on(t.orderId),
    index("receipts_reviewed_by_idx").on(t.reviewedBy),
    check(
      "receipt_mime_allowed",
      sql`${t.mimeType} IN ('image/jpeg','image/png','image/webp','application/pdf')`,
    ),
    check("receipt_size_limit", sql`${t.sizeBytes} <= 5242880`), // 5MB
  ],
);

/* ═════════════════════════ الإعدادات ═════════════════════════ */

/** الحسابات البنكية — يدخلها الأدمن بحرية وتظهر للعميل كما هي */
export const bankAccounts = pgTable("bank_accounts", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  bankName: text("bank_name").notNull(),
  accountHolder: text("account_holder").notNull(),
  iban: text("iban"),
  accountNumber: text("account_number"),
  currency: text("currency").notNull().default("TRY"),
  instructions: text("instructions"), // نص حر: "اكتب رقم الطلب بالوصف"
  isActive: boolean("is_active").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
  ...timestamps,
});

/** سجل أسعار الصرف — آخر سجل هو الساري */
export const exchangeRates = pgTable(
  "exchange_rates",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    usdToTry: numeric("usd_to_try", { precision: 12, scale: 4 }).notNull(),
    createdBy: text("created_by").references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("exchange_rates_created_idx").on(t.createdAt),
    index("exchange_rates_created_by_idx").on(t.createdBy),
    check("rate_positive", sql`${t.usdToTry} > 0`),
  ],
);

/**
 * صفحات المحتوى (جلسة 10.1): النصوص القانونية (`isLegal` — صفحات نظام بروابط ثابتة) وصفحات
 * المالك (`/صفحات/<slug>`). `title`/`body` = النسخة المنشورة (Markdown)؛ `draftTitle`/`draftBody`
 * = تعديل محفوظ ما انشر (null = ما في). صفحة `draft` ما إلها نسخة منشورة: نصها بـ `title`/`body`.
 */
export const contentPages = pgTable(
  "content_pages",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    /** صفحة نظام: مفتاح الصفحة القانونية (`kvkk`)؛ صفحة المالك: slug عربي (`من-نحن`) */
    slug: text("slug").notNull(),
    locale: localeEnum("locale").notNull().default("ar"),
    title: text("title").notNull(),
    body: text("body").notNull().default(""),
    draftTitle: text("draft_title"),
    draftBody: text("draft_body"),
    status: contentPageStatusEnum("status").notNull().default("draft"),
    isLegal: boolean("is_legal").notNull().default(false),
    /** آخر نشر */
    publishedAt: timestamp("published_at", { withTimezone: true }),
    updatedBy: text("updated_by").references(() => users.id),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("content_pages_locale_slug_uq").on(t.locale, t.slug),
    index("content_pages_updated_by_idx").on(t.updatedBy),
  ],
);

/** إعدادات عامة كـ key/value — الأنواع معرّفة تحت بـ StoreSettings */
export const settings = pgTable(
  "settings",
  {
    key: text("key").primaryKey(),
    value: jsonb("value").notNull(),
    updatedBy: text("updated_by").references(() => users.id),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("settings_updated_by_idx").on(t.updatedBy)],
);

export type StoreSettings = {
  payment_methods: { bank_transfer: boolean; whatsapp: boolean; cod: boolean };
  /** مهلة حجز المخزون بالساعات لكل طريقة. null = بدون إلغاء تلقائي (الافتراضي 48) */
  reservation_windows: { bank_transfer: number | null; whatsapp: number | null };
  /** التوكن بمتغيرات البيئة، مش بالداتابيز. `events` ناقص (صف قديم) = الكل مفعّل */
  telegram: { chatId: string; events?: TelegramEvents };
  shipping: {
    mode: "table" | "flat";
    flatRateUsdCents?: number;
    freeShippingThresholdUsdCents?: number | null;
    defaultDesi: number; // لما المنتج ما إله desi
  };
  inventory: { defaultLowStockThreshold: number; expiryWarningDays: number };
  currency: { defaultForTurkey: "TRY"; defaultOther: "USD" | "TRY" };
  /** بيانات المتجر للواجهة (الفوتر، صفحة الطلب، JSON-LD LocalBusiness). واتساب المتجر = `store_profile.whatsapp` */
  store_profile: StoreProfile;
  /** بانر العرض بالرئيسية («عرض الأسبوع») — من لوحة الإعدادات */
  home_banner: HomeBanner;
};

/** تنبيهات تيليجرام اللي بتنبعت (لوحة الإعدادات) */
/** تنبيهات تيليجرام. مفتاح ناقص (صف قديم) = مفعّل */
export type TelegramEvents = {
  newOrder: boolean;
  receipt: boolean;
  /** طلب نزّل حجم لعند حد المخزون القليل أو تحته */
  lowStock?: boolean;
  /** حجز (حوالة/واتساب) بتخلص مهلته خلال 6 ساعات */
  dueSoon?: boolean;
};

/**
 * بانر الرئيسية. `enabled: false` ← ما بينعرض. الهدف بالـ id (مش slug) حتى يضل صحيح بكل
 * اللغات ولو تغيّر الـ slug؛ هدف مش فعّال ← البانر بدون زر.
 */
export type HomeBanner = {
  enabled: boolean;
  badge?: LocalizedText; //               «عرض الأسبوع»
  headline?: LocalizedText; //            السطر الكبير: «خصم 15%»
  title: LocalizedText; //                «على سيروم فيتامين سي»
  note?: LocalizedText; //                «العرض ساري حتى نفاد الكمية.»
  cta: LocalizedText; //                  «تسوّق العرض»
  target:
    | { kind: "all" }
    | { kind: "category"; categoryId: number }
    | { kind: "product"; productId: number };
  /* الشكل (جلسة 8.5) — ناقص (صف قديم) = الافتراضي: brand / start / compact / light */
  theme?: BannerTheme;
  align?: "start" | "center";
  size?: "compact" | "large";
  button?: "light" | "buy";
  /** صورة على الـ bucket العام (`banners/<uuid>.webp`) */
  imageKey?: string;
  /** background = ورا النص بطبقة غامقة، side = جنب النص (فوقه على الموبايل) */
  imageLayout?: "background" | "side";
  /** جدولة (ISO، UTC): بيظهر من/لحد. null/ناقص = بدون حد */
  startsAt?: string | null;
  endsAt?: string | null;
};

export type BannerTheme = "brand" | "buy" | "sale" | "dark";

export type StoreProfile = {
  name: LocalizedText;
  phone: string; //                       E.164
  whatsapp: string; //                    E.164
  email: string;
  address: LocalizedText;
  mapUrl?: string;
  workingHours: LocalizedText;
  social: { instagram?: string; facebook?: string; tiktok?: string };
  footerText: LocalizedText;
  logoKey?: string; //                    R2 public bucket
};
