/**
 * شركات الشحن — قائمة ثابتة بالكود (قرار أحمد، 2026-11-17، جلسة 7.3). الجدول فيه `carrierName`
 * و `trackingNumber` بس (بدون رابط)، فرابط "تتبّع الشحنة على موقع الشركة" بيطلع من هون حسب الاسم.
 * لوحة الأدمن (8.x) بتختار الاسم من هالقائمة، وأي اسم غير معروف ← رقم التتبع وزر النسخ بس.
 *
 * `trackingUrl`: صفحة التتبع الرسمية. `{n}` = رقم التتبع إذا الموقع بيقبله بالرابط.
 * ⚠️ ما في رابط مباشر بالرقم مأكَّد لأي شركة لسا (مواقعها بتمنع الفحص الآلي) — الموجود هون صفحات
 * تتبع اتأكدنا إنها موجودة، والزبون بيلصق الرقم المنسوخ فيها. شركة بدون رابط مأكَّد ← `null`.
 * قبل ما تضيف قالب `{n}`: جرّبه بالمتصفح برقم حقيقي.
 */
export type Carrier = {
  id: string;
  /** الاسم كما بيظهر للزبون ويتخزّن بـ `orders.carrier_name` */
  name: string;
  /** أسماء تانية ممكن الأدمن يكتبها (بعد `normalizeCarrierName`) */
  aliases: readonly string[];
  trackingUrl: string | null;
};

export const CARRIERS: readonly Carrier[] = [
  { id: "yurtici", name: "Yurtiçi Kargo", aliases: ["yurtici"], trackingUrl: null },
  {
    id: "aras",
    name: "Aras Kargo",
    aliases: ["aras"],
    // الرئيسية فيها خانة "Kargo takip" (2026-11-17)
    trackingUrl: "https://www.araskargo.com.tr/",
  },
  {
    id: "dhl-ecommerce",
    name: "DHL eCommerce (MNG Kargo)",
    aliases: ["mng", "dhl ecommerce", "dhl", "dhl ecommerce mng"],
    // mngkargo.com.tr بيحوّل لهون (2026-11-17)
    trackingUrl: "https://www.dhlecommerce.com.tr/gonderitakip",
  },
  { id: "ptt", name: "PTT Kargo", aliases: ["ptt"], trackingUrl: null },
  { id: "surat", name: "Sürat Kargo", aliases: ["surat"], trackingUrl: null },
  { id: "hepsijet", name: "HepsiJet", aliases: ["hepsijet", "hepsi jet"], trackingUrl: null },
  {
    id: "trendyol-express",
    name: "Trendyol Express",
    aliases: ["trendyol", "trendyol express"],
    trackingUrl: null,
  },
  { id: "kolay-gelsin", name: "Kolay Gelsin", aliases: ["kolay gelsin"], trackingUrl: null },
  { id: "ups", name: "UPS", aliases: ["ups"], trackingUrl: null },
];

/** "  Yurtiçi KARGO " ← "yurtici": حروف تركية لاتينية، أحرف صغيرة، بدون كلمة kargo */
export function normalizeCarrierName(name: string): string {
  return name
    .toLocaleLowerCase("tr")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/ı/g, "i")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\bkargo\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function findCarrier(name: string | null | undefined): Carrier | null {
  if (!name) return null;
  const key = normalizeCarrierName(name);
  if (!key) return null;
  return (
    CARRIERS.find(
      (c) => normalizeCarrierName(c.name) === key || c.aliases.some((a) => a === key),
    ) ?? null
  );
}

/** رابط التتبع لشحنة، أو null (شركة غير معروفة أو بدون رابط) */
export function carrierTrackingUrl(
  carrierName: string | null | undefined,
  trackingNumber: string | null | undefined,
): string | null {
  const template = findCarrier(carrierName)?.trackingUrl;
  if (!template) return null;
  if (!template.includes("{n}")) return template;
  if (!trackingNumber?.trim()) return null;
  return template.replace("{n}", encodeURIComponent(trackingNumber.trim()));
}
