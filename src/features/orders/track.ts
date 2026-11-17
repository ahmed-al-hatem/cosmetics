/**
 * تتبّع الطلب (`/track`) — منطق نقي، بينختبر لحاله وبيشتغل بالسيرفر والمتصفح.
 */

/** نفس شكل `randomBytes(24).toString("base64url")` بـ createOrder — غيره ما بيوصل للـ DB */
const TOKEN_RE = /^[A-Za-z0-9_-]{16,64}$/;

export function isTrackingToken(value: unknown): value is string {
  return typeof value === "string" && TOKEN_RE.test(value);
}

/**
 * رقم الطلب كما كتبه الزبون ← العدد المخزّن. الصفحة بتعرضه `#10482` والتصميم `SK-10482`،
 * فبنقبل الاتنين ومعهم الرقم لحاله والمسافات. غير هيك ← null.
 */
export function parseOrderNumber(raw: string): number | null {
  const match = /^(?:#|SK)?[\s-]*(\d{1,9})$/i.exec(raw.replace(/\s+/g, "").trim());
  if (!match) return null;
  const n = Number(match[1]);
  return n > 0 ? n : null;
}

/** حد محاولات التتبّع لكل IP (كل المحاولات، الناجحة والفاشلة) */
export const TRACK_LIMIT = { max: 10, windowMs: 15 * 60_000 } as const;
