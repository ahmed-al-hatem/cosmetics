// Flat config. Next 16 ما فيه `next lint` ← `pnpm lint` = `eslint .`
// بدون type-aware rules (قواعد الحدود ما بتحتاج types، والـ typed linting أبطأ بكتير).
import next from "eslint-config-next";
import prettier from "eslint-config-prettier/flat";

const DOMAINS = [
  "catalog",
  "cart",
  "checkout",
  "orders",
  "payments",
  "inventory",
  "overview",
  "settings",
  "auth",
];

// ⚠️ بالـ flat config، آخر block بيطابق الملف بيستبدل `no-restricted-imports` كاملة (ما بيدمج).
// فكل block تحت بيحمل كل المحظورات اللي بتنطبق على ملفاته.
const noDbConnection = [
  {
    name: "@/db",
    message:
      "الاتصال بالـ DB بس من features/*/server و lib و db و scripts و test. الأنواع والـ enums من @/db/schema.",
  },
  { name: "@/db/index", message: "استعمل @/db/schema للأنواع؛ الاتصال بس من features/*/server." },
];

// الروابط والتحويلات الداخلية من @/i18n/navigation بس (بتترجم المسار حسب اللغة).
// notFound و useSearchParams من next/navigation مسموحين.
const NAV_MESSAGE =
  "استعمل Link/redirect/useRouter/usePathname من @/i18n/navigation (مسارات مترجمة).";
const noRawNavigation = [
  { name: "next/link", message: NAV_MESSAGE },
  {
    name: "next/navigation",
    importNames: ["redirect", "permanentRedirect", "useRouter", "usePathname"],
    message: NAV_MESSAGE,
  },
  // proxy.ts بيعمل rewrite للمسار مع اللغة، فـ revalidatePath بالرابط الظاهر ما بيطابق شي (وبدون خطأ)
  {
    name: "next/cache",
    importNames: ["revalidatePath"],
    message:
      "استعمل revalidateLocalePath/revalidateAllPages من @/i18n/revalidate (المسار الداخلي مع اللغة).",
  },
];

// الصور من StoreImage بس (loader النسخ + رجوع للأصلية إذا نسخة ناقصة، issue #6)
const noRawImage = [
  {
    name: "next/image",
    message:
      "استعمل StoreImage من @/components/store-image (نسخ R2 + رجوع للأصلية). next/image مباشرة بيتخطى الـ fallback.",
  },
];

// كل block بيحمل noRawNavigation و noRawImage، لأن آخر block بيطابق الملف بيستبدل القاعدة كاملة
const restrict = (paths = [], patterns = []) => [
  "error",
  { paths: [...noRawNavigation, ...noRawImage, ...paths], patterns },
];

// قاعدة RTL — نفس regex الـ rtl-ui skill. الاتجاهات الفيزيائية ممنوعة، الـ logical (ms/me/ps/pe/start/end) بس.
const PHYSICAL =
  "/(^|[\\s:!])-?(ml|mr|pl|pr|left|right)-[0-9a-z\\[]|(^|[\\s:!])text-(left|right)\\b|(^|[\\s:!])border-(l|r)\\b|(^|[\\s:!])rounded-(l|r|tl|tr|bl|br)\\b/";
const RTL_MESSAGE =
  "اتجاه فيزيائي بالـ className — استعمل ms-/me-/ps-/pe-/start-/end-/text-start (rtl-ui).";
const CLASS_CALLS = "CallExpression[callee.name=/^(cn|clsx|cva)$/]";

const config = [
  { ignores: [".next/**", "drizzle/**", "node_modules/**", "next-env.d.ts", "*.tsbuildinfo"] },
  ...next,

  // الأساس لكل src/ (features/*/server و lib كمان) — الـ blocks اللي بعده بتستبدله لملفاتها
  { files: ["src/**/*.{ts,tsx}"], rules: { "no-restricted-imports": restrict() } },

  // @/db ممنوع برا الطبقات المسموحة
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: [
      "src/features/*/server/**",
      "src/lib/**",
      "src/db/**",
      "src/scripts/**",
      "src/test/**",
      "**/*.int.test.ts",
    ],
    rules: { "no-restricted-imports": restrict(noDbConnection) },
  },

  // app/ = routing بس (اختبار التكامل جنب الـ route مستثنى، متل باقي *.int.test.ts)
  {
    files: ["src/app/**/*.{ts,tsx}"],
    ignores: ["**/*.int.test.ts"],
    rules: {
      "no-restricted-imports": restrict(noDbConnection, [
        {
          group: ["drizzle-orm", "drizzle-orm/*"],
          message: "app/ routing بس — الاستعلامات بـ features/*/server.",
        },
      ]),
    },
  },

  // utils/ نقية (سيرفر + كلاينت). بدون @/db نهائياً، ولا حتى @/db/schema
  {
    files: ["src/utils/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": restrict(
        [...noDbConnection, { name: "server-only", message: "utils/ لازم تشتغل بالكلاينت كمان." }],
        [
          { group: ["@/db/*"], message: "utils/ نقية: بدون @/db/* (حتى schema)." },
          { group: ["@/lib/*", "@/features/*"], message: "utils/ نقية: بدون lib أو features." },
          { group: ["next", "next/*"], message: "utils/ نقية: بدون next/*." },
        ],
      ),
    },
  },

  // lib/ بنية تحتية — ما بتعرف شي عن features. بدون استثناءات
  {
    files: ["src/lib/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": restrict(
        [],
        [{ group: ["@/features/*"], message: "lib/ ما بتستورد من features — مرّر القيم كوسائط." }],
      ),
    },
  },

  // features/<A>/components ما بتستورد components تبع feature تانية (server و schemas مسموحين)
  ...DOMAINS.map((domain) => ({
    files: [`src/features/${domain}/components/**/*.{ts,tsx}`],
    rules: {
      "no-restricted-imports": restrict(noDbConnection, [
        {
          group: DOMAINS.filter((d) => d !== domain).map((d) => `@/features/${d}/components/**`),
          message:
            "ممنوع تستورد components feature تانية — انقلها لـ components/ أو استعمل server/schemas.",
        },
      ]),
    },
  })),

  // RTL
  {
    files: ["src/**/*.tsx"],
    rules: {
      "no-restricted-syntax": [
        "error",
        // مباشرة بالـ className (نص أو {"..."} أو template) — جوا cn() بتمسكها القاعدة اللي بعدها
        {
          selector: `JSXAttribute[name.name="className"] > Literal[value=${PHYSICAL}]`,
          message: RTL_MESSAGE,
        },
        {
          selector: `JSXAttribute[name.name="className"] > JSXExpressionContainer > Literal[value=${PHYSICAL}]`,
          message: RTL_MESSAGE,
        },
        {
          selector: `JSXAttribute[name.name="className"] > JSXExpressionContainer > TemplateLiteral > TemplateElement[value.raw=${PHYSICAL}]`,
          message: RTL_MESSAGE,
        },
        { selector: `${CLASS_CALLS} Literal[value=${PHYSICAL}]`, message: RTL_MESSAGE },
        { selector: `${CLASS_CALLS} TemplateElement[value.raw=${PHYSICAL}]`, message: RTL_MESSAGE },
      ],
    },
  },

  // متغيرات البيئة من @/config/env بس. load-env و target-test بيختاروا الـ DB قبل أي import لـ @/db
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/config/env.ts", "src/db/load-env.ts", "src/db/scripts/target-test.ts"],
    rules: {
      "no-restricted-properties": [
        "error",
        {
          object: "process",
          property: "env",
          message: "استعمل serverEnv/clientEnv من @/config/env (متحقق منها بـ Zod).",
        },
      ],
    },
  },

  // الملف الوحيد اللي بيستدعي revalidatePath مباشرة
  { files: ["src/i18n/revalidate.ts"], rules: { "no-restricted-imports": "off" } },

  // الملفين الوحيدين اللي بيستوردوا next/image: الغلاف نفسه، والـ loader (type بس)
  {
    files: ["src/components/store-image.tsx", "src/features/catalog/image-loader.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        { paths: [...noRawNavigation, ...noDbConnection], patterns: [] },
      ],
    },
  },

  prettier,
];

export default config;
