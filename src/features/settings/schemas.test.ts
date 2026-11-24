import { describe, expect, it } from "vitest";
import {
  bankAccountSchema,
  homeBannerSchema,
  settingsFormSchema,
  type BankAccountFormInput,
  type SettingsFormInput,
  storeProfileSchema,
  type HomeBannerFormInput,
  type StoreProfileFormInput,
} from "./schemas";

const valid: StoreProfileFormInput = {
  name: { ar: " متجر التجربة ", tr: "" },
  phone: "0532 123 45 67",
  whatsapp: "+90 532 123 45 67",
  email: " Shop@Example.com ",
  address: { ar: "إسطنبول، الفاتح" },
  mapUrl: "",
  workingHours: { ar: "كل يوم ١٠–٢٢" },
  social: { instagram: "https://instagram.com/shop", facebook: "" },
  footerText: { ar: "نص الفوتر" },
};

describe("storeProfileSchema", () => {
  it("بيطبّع الهاتف لـ E.164 والإيميل لأحرف صغيرة، والفاضي ← undefined", () => {
    const out = storeProfileSchema.parse(valid);
    expect(out.phone).toBe("+905321234567");
    expect(out.whatsapp).toBe("+905321234567");
    expect(out.email).toBe("shop@example.com");
    expect(out.name).toEqual({ ar: "متجر التجربة", tr: undefined });
    expect(out.mapUrl).toBeUndefined();
    expect(out.social).toEqual({ instagram: "https://instagram.com/shop", facebook: undefined });
  });

  it("العربي إلزامي", () => {
    const r = storeProfileSchema.safeParse({ ...valid, name: { ar: "  " } });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.path).toEqual(["name", "ar"]);
  });

  it.each(["http://instagram.com/shop", "javascript:alert(1)", "not a url"])(
    "رابط مش https مرفوض: %s",
    (url) => {
      const r = storeProfileSchema.safeParse({ ...valid, social: { instagram: url } });
      expect(r.success).toBe(false);
      expect(r.error?.issues[0]?.message).toBe("invalid_https_url");
    },
  );

  it("هاتف غلط ← invalid_phone", () => {
    const r = storeProfileSchema.safeParse({ ...valid, whatsapp: "123" });
    expect(r.error?.issues[0]).toMatchObject({ path: ["whatsapp"], message: "invalid_phone" });
  });
});

const banner: HomeBannerFormInput = {
  enabled: true,
  badge: { ar: "عرض الأسبوع" },
  headline: { ar: "خصم 15%" },
  title: { ar: " على سيروم فيتامين سي " },
  note: { ar: "" },
  cta: { ar: "تسوّق العرض" },
  target: { kind: "product", productId: "12" },
};

describe("homeBannerSchema", () => {
  it("بيقصّ النصوص، والاختياري الفاضي ← undefined، والـ id رقم", () => {
    const out = homeBannerSchema.parse(banner);
    expect(out.title).toEqual({ ar: "على سيروم فيتامين سي" });
    expect(out.note).toBeUndefined();
    expect(out.badge).toEqual({ ar: "عرض الأسبوع" });
    expect(out.target).toEqual({ kind: "product", productId: 12 });
  });

  it("العنوان والزر إلزاميين", () => {
    const r = homeBannerSchema.safeParse({ ...banner, cta: { ar: " " } });
    expect(r.error?.issues[0]?.path).toEqual(["cta", "ar"]);
  });

  it("هدف غلط مرفوض", () => {
    expect(homeBannerSchema.safeParse({ ...banner, target: { kind: "brand" } }).success).toBe(
      false,
    );
    expect(
      homeBannerSchema.safeParse({ ...banner, target: { kind: "category", categoryId: 0 } })
        .success,
    ).toBe(false);
  });
});

const settingsForm: SettingsFormInput = {
  profile: { ...valid, phone: "", email: "", address: { ar: "" } },
  rate: " 34,25 ",
  shipping: { mode: "flat", flatRate: "3.5", freeThreshold: "" },
  payments: {
    bank_transfer: true,
    whatsapp: true,
    cod: false,
    bankHours: "48",
    whatsappHours: "",
  },
  telegram: {
    chatId: "-1001234567890",
    newOrder: true,
    receipt: false,
    lowStock: true,
    dueSoon: false,
  },
  banner: { ...banner, enabled: false, title: { ar: "" }, cta: { ar: "" } },
};

describe("settingsFormSchema", () => {
  it('بيطبّع: السعر لأربع خانات، الدولار لسنت، الساعات لرقم، والفاضي ← null / ""', () => {
    const out = settingsFormSchema.parse(settingsForm);
    expect(out.rate).toBe("34.2500");
    expect(out.shipping).toEqual({ mode: "flat", flatRate: 350, freeThreshold: null });
    expect(out.payments).toMatchObject({ bankHours: 48, whatsappHours: null });
    expect(out.profile.phone).toBe("");
    expect(out.profile.email).toBe("");
  });

  it("بانر مطفي بدون عنوان مقبول، ومفعّل بدون عنوان مرفوض", () => {
    expect(settingsFormSchema.safeParse(settingsForm).success).toBe(true);
    const r = settingsFormSchema.safeParse({
      ...settingsForm,
      banner: { ...settingsForm.banner, enabled: true },
    });
    expect(r.error?.issues.map((i) => i.path.join("."))).toEqual([
      "banner.title.ar",
      "banner.cta.ar",
    ]);
  });

  it.each([
    ["0", "rate"],
    ["-1", "rate"],
    ["1.23456", "rate"],
    ["abc", "rate"],
  ])("سعر صرف غلط %s ← invalid_rate", (rate, path) => {
    const r = settingsFormSchema.safeParse({ ...settingsForm, rate });
    expect(r.error?.issues[0]).toMatchObject({ path: [path], message: "invalid_rate" });
  });

  it("وضع الثابت بدون أجرة ← مطلوب", () => {
    const r = settingsFormSchema.safeParse({
      ...settingsForm,
      shipping: { mode: "flat", flatRate: "", freeThreshold: "" },
    });
    expect(r.error?.issues[0]).toMatchObject({
      path: ["shipping", "flatRate"],
      message: "invalid_required",
    });
  });

  it("ولا طريقة دفع ← invalid_no_payment، وساعات برا 1–720 ← invalid_hours", () => {
    const r = settingsFormSchema.safeParse({
      ...settingsForm,
      payments: {
        bank_transfer: false,
        whatsapp: false,
        cod: false,
        bankHours: "0",
        whatsappHours: "",
      },
    });
    expect(r.error?.issues.map((i) => i.message)).toEqual(["invalid_hours", "invalid_no_payment"]);
  });

  it("واتساب مفعّل بدون رقم المتجر ← invalid_whatsapp_needed", () => {
    const r = settingsFormSchema.safeParse({
      ...settingsForm,
      profile: { ...settingsForm.profile, whatsapp: "" },
    });
    expect(r.error?.issues[0]).toMatchObject({
      path: ["profile", "whatsapp"],
      message: "invalid_whatsapp_needed",
    });
  });

  it.each(["12", "abc", "@ab", "1 2 3"])("chat id غلط: %s", (chatId) => {
    const r = settingsFormSchema.safeParse({
      ...settingsForm,
      telegram: { ...settingsForm.telegram, chatId },
    });
    expect(r.error?.issues[0]?.message).toBe("invalid_chat_id");
  });
});

describe("bankAccountSchema", () => {
  const account: BankAccountFormInput = {
    bankName: " Ziraat ",
    accountHolder: "SAM",
    iban: "tr33 0006 1005 1978 6457 8413 26",
    accountNumber: "",
    currency: "TRY",
    instructions: "",
    isActive: true,
  };

  it("IBAN بدون فراغات وبأحرف كبيرة، والفاضي ← null", () => {
    expect(bankAccountSchema.parse(account)).toMatchObject({
      bankName: "Ziraat",
      iban: "TR330006100519786457841326",
      accountNumber: null,
      instructions: null,
    });
  });

  it("IBAN تركي بطول غلط ← invalid_iban", () => {
    const r = bankAccountSchema.safeParse({ ...account, iban: "TR33 0006 1005" });
    expect(r.error?.issues[0]?.message).toBe("invalid_iban");
  });

  it("بدون IBAN ولا رقم حساب ← invalid_iban_or_account", () => {
    const r = bankAccountSchema.safeParse({ ...account, iban: "" });
    expect(r.error?.issues[0]).toMatchObject({
      path: ["iban"],
      message: "invalid_iban_or_account",
    });
  });
});

describe("homeBannerSchema — الشكل والصورة والجدولة", () => {
  it("الافتراضي لصف قديم، والجدولة بتوقيت إسطنبول ← ISO", () => {
    const out = homeBannerSchema.parse({
      ...banner,
      startsAt: "2026-12-01T09:00",
      endsAt: "",
    });
    expect(out).toMatchObject({
      theme: "brand",
      align: "start",
      size: "compact",
      button: "light",
      imageLayout: "background",
      startsAt: "2026-12-01T06:00:00.000Z",
      endsAt: null,
    });
    expect(out.imageKey).toBeUndefined();
  });

  it("النهاية قبل البداية ← invalid_banner_schedule", () => {
    const r = homeBannerSchema.safeParse({
      ...banner,
      startsAt: "2026-12-08T09:00",
      endsAt: "2026-12-01T09:00",
    });
    expect(r.error?.issues[0]).toMatchObject({
      path: ["endsAt"],
      message: "invalid_banner_schedule",
    });
  });

  it("مفتاح صورة مش من رفع البانر مرفوض", () => {
    const ok = "banners/0b6f2a1e-3c4d-4e5f-8a9b-0c1d2e3f4a5b.webp";
    expect(homeBannerSchema.parse({ ...banner, imageKey: ok }).imageKey).toBe(ok);
    for (const imageKey of ["products/1/x.webp", "receipts/a/b.pdf", "banners/../x.webp"]) {
      expect(homeBannerSchema.safeParse({ ...banner, imageKey }).success).toBe(false);
    }
  });
});
