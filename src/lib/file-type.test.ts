import { describe, expect, it } from "vitest";
import { checkReceiptFile, detectFileType, RECEIPT_MAX_BYTES } from "./file-type";

/** ملف بهيدر معيّن وباقيه أصفار */
function bytes(header: number[] | string, size = 64): Uint8Array<ArrayBuffer> {
  const h = typeof header === "string" ? a(header) : header;
  const out = new Uint8Array(Math.max(size, h.length));
  out.set(h);
  return out;
}

const a = (s: string) => [...s].map((c) => c.charCodeAt(0));

const JPEG = [0xff, 0xd8, 0xff, 0xe0];
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const WEBP = [...a("RIFF"), 0x24, 0, 0, 0, ...a("WEBP")];
const PDF = "%PDF-1.7";
const EXE = [0x4d, 0x5a, 0x90, 0x00]; // "MZ"

describe("detectFileType", () => {
  it.each([
    ["jpeg", JPEG, "image/jpeg", "jpg"],
    ["png", PNG, "image/png", "png"],
    ["webp", WEBP, "image/webp", "webp"],
    ["pdf", PDF, "application/pdf", "pdf"],
  ] as const)("detects %s", (_, header, mime, ext) => {
    expect(detectFileType(bytes(header as number[] | string))).toEqual({ mime, ext });
  });

  it("rejects RIFF that is not WEBP (e.g. WAV)", () => {
    expect(detectFileType(bytes([...a("RIFF"), 0, 0, 0, 0, ...a("WAVE")]))).toBeNull();
  });

  it("rejects a truncated signature", () => {
    expect(detectFileType(new Uint8Array([0x89, 0x50, 0x4e]))).toBeNull();
  });
});

describe("checkReceiptFile", () => {
  it("accepts a valid image", () => {
    expect(checkReceiptFile(bytes(PNG, 1000))).toEqual({
      ok: true,
      size: 1000,
      mime: "image/png",
      ext: "png",
    });
  });

  it("rejects an exe named .jpg with browser MIME image/jpeg", async () => {
    // الاسم والـ MIME من المتصفح ما إلهم أي دور — بس البايتات
    const file = new File([bytes(EXE)], "receipt.jpg", { type: "image/jpeg" });
    const result = checkReceiptFile(new Uint8Array(await file.arrayBuffer()));
    expect(result).toEqual({ ok: false, code: "FILE_TYPE_NOT_ALLOWED" });
  });

  it("rejects an empty file", () => {
    expect(checkReceiptFile(new Uint8Array(0))).toEqual({ ok: false, code: "FILE_EMPTY" });
  });

  it("accepts exactly 4MB", () => {
    const r = checkReceiptFile(bytes(JPEG, RECEIPT_MAX_BYTES));
    expect(r.ok).toBe(true);
  });

  it("rejects 4MB + 1 byte", () => {
    expect(checkReceiptFile(bytes(JPEG, RECEIPT_MAX_BYTES + 1))).toEqual({
      ok: false,
      code: "FILE_TOO_LARGE",
    });
  });

  it("rejects a file larger than 5MB", () => {
    expect(checkReceiptFile(bytes(PDF, 5 * 1024 * 1024 + 1))).toEqual({
      ok: false,
      code: "FILE_TOO_LARGE",
    });
  });
});
