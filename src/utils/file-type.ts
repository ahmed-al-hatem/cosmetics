/**
 * كشف نوع الملف من أول بايتات (magic bytes) — مش من الامتداد ولا من الـ MIME
 * اللي بيبعته المتصفح، لأنهم الاتنين بيتحكم فيهم العميل.
 */

export type ReceiptMime = "image/jpeg" | "image/png" | "image/webp" | "application/pdf";
export type FileType = { mime: ReceiptMime; ext: "jpg" | "png" | "webp" | "pdf" };

/** 4MB: حد Vercel للـ request ~4.5MB. الـ CHECK بالداتابيز 5MB */
export const RECEIPT_MAX_BYTES = 4 * 1024 * 1024;

const startsWith = (bytes: Uint8Array, sig: number[], offset = 0) =>
  bytes.length >= offset + sig.length && sig.every((b, i) => bytes[offset + i] === b);

const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));

export function detectFileType(bytes: Uint8Array): FileType | null {
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return { mime: "image/jpeg", ext: "jpg" };
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return { mime: "image/png", ext: "png" };
  }
  if (startsWith(bytes, ascii("RIFF")) && startsWith(bytes, ascii("WEBP"), 8)) {
    return { mime: "image/webp", ext: "webp" };
  }
  if (startsWith(bytes, ascii("%PDF-"))) return { mime: "application/pdf", ext: "pdf" };
  return null;
}

export const RECEIPT_FILE_ERROR_CODES = [
  "FILE_EMPTY",
  "FILE_TOO_LARGE",
  "FILE_TYPE_NOT_ALLOWED",
] as const;
export type ReceiptFileError = (typeof RECEIPT_FILE_ERROR_CODES)[number];

export function checkReceiptFile(
  bytes: Uint8Array,
): ({ ok: true; size: number } & FileType) | { ok: false; code: ReceiptFileError } {
  if (bytes.length === 0) return { ok: false, code: "FILE_EMPTY" };
  if (bytes.length > RECEIPT_MAX_BYTES) return { ok: false, code: "FILE_TOO_LARGE" };
  const type = detectFileType(bytes);
  if (!type) return { ok: false, code: "FILE_TYPE_NOT_ALLOWED" };
  return { ok: true, size: bytes.length, ...type };
}
