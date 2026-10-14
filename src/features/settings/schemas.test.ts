import { describe, expect, it } from "vitest";
import { storeProfileSchema, type StoreProfileFormInput } from "./schemas";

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
