import { describe, expect, it } from "vitest";
import { CARRIERS, carrierTrackingUrl, findCarrier, normalizeCarrierName } from "./carriers";

describe("normalizeCarrierName", () => {
  it("بيوحّد الحروف التركية والكلمة kargo", () => {
    expect(normalizeCarrierName("  Yurtiçi KARGO ")).toBe("yurtici");
    expect(normalizeCarrierName("SÜRAT Kargo")).toBe("surat");
    expect(normalizeCarrierName("DHL eCommerce (MNG Kargo)")).toBe("dhl ecommerce mng");
  });
});

describe("findCarrier", () => {
  it("بالاسم الكامل أو اسم بديل", () => {
    expect(findCarrier("Aras Kargo")?.id).toBe("aras");
    expect(findCarrier(" aras ")?.id).toBe("aras");
    expect(findCarrier("MNG Kargo")?.id).toBe("dhl-ecommerce");
  });
  it("غير معروف أو فاضي ← null", () => {
    expect(findCarrier("Kargo")).toBeNull();
    expect(findCarrier("شركة محلية")).toBeNull();
    expect(findCarrier(null)).toBeNull();
  });
  it("كل اسم بالقائمة بيلاقي حاله", () => {
    for (const c of CARRIERS) expect(findCarrier(c.name)?.id).toBe(c.id);
  });
});

describe("carrierTrackingUrl", () => {
  it("كل الروابط https", () => {
    for (const c of CARRIERS) if (c.trackingUrl) expect(c.trackingUrl).toMatch(/^https:\/\//);
  });
  it("شركة برابط ← الرابط، بدون رابط ← null", () => {
    expect(carrierTrackingUrl("Aras Kargo", "AR-1")).toBe("https://www.araskargo.com.tr/");
    expect(carrierTrackingUrl("PTT Kargo", "1")).toBeNull();
    expect(carrierTrackingUrl("مجهول", "1")).toBeNull();
  });
});
