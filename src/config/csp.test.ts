import { describe, expect, it } from "vitest";
import { buildCsp, r2PrivateOrigin, securityHeaders } from "./csp";

function directive(csp: string, name: string): string[] {
  const found = csp.split("; ").find((d) => d.startsWith(`${name} `));
  return found ? found.split(" ").slice(1) : [];
}

function header(headers: { key: string; value: string }[], key: string) {
  return headers.find((h) => h.key === key)?.value;
}

describe("buildCsp", () => {
  it("img-src فيه origin الـ R2 بس (بدون المسار)", () => {
    const csp = buildCsp({ r2PublicUrl: "https://pub.r2.dev/store", dev: false });
    expect(directive(csp, "img-src")).toEqual(["'self'", "data:", "blob:", "https://pub.r2.dev"]);
  });

  it("img-src فيه origin الروابط الموقّعة للـ bucket الخاص (معاينة الإشعار)", () => {
    const origin = r2PrivateOrigin("abc123", "receipts");
    expect(origin).toBe("https://receipts.abc123.r2.cloudflarestorage.com");
    expect(directive(buildCsp({ r2PrivateOrigin: origin, dev: false }), "img-src")).toContain(
      "https://receipts.abc123.r2.cloudflarestorage.com",
    );
    expect(r2PrivateOrigin(undefined, "receipts")).toBeUndefined();
  });

  it("بدون R2 (الـ CI) ← ما في host زيادة", () => {
    expect(directive(buildCsp({ dev: false }), "img-src")).toEqual(["'self'", "data:", "blob:"]);
  });

  it("ما فيه nonce (الـ ISR)", () => {
    expect(buildCsp({ r2PublicUrl: "https://cdn.example.com", dev: false })).not.toMatch(/nonce-/);
  });

  it("Turnstile مسموح بالـ script والـ frame والـ connect", () => {
    const csp = buildCsp({ dev: false });
    for (const name of ["script-src", "frame-src", "connect-src"]) {
      expect(directive(csp, name)).toContain("https://challenges.cloudflare.com");
    }
  });

  it("'unsafe-eval' بالـ dev بس", () => {
    expect(directive(buildCsp({ dev: true }), "script-src")).toContain("'unsafe-eval'");
    expect(directive(buildCsp({ dev: false }), "script-src")).not.toContain("'unsafe-eval'");
  });

  it("ممنوع الـ framing والـ plugins", () => {
    const csp = buildCsp({ dev: false });
    expect(directive(csp, "frame-ancestors")).toEqual(["'none'"]);
    expect(directive(csp, "object-src")).toEqual(["'none'"]);
    expect(directive(csp, "base-uri")).toEqual(["'self'"]);
    expect(directive(csp, "form-action")).toEqual(["'self'"]);
  });
});

describe("securityHeaders", () => {
  it("Report-Only افتراضياً", () => {
    const headers = securityHeaders({ dev: false, enforce: false });
    expect(header(headers, "Content-Security-Policy-Report-Only")).toBeDefined();
    expect(header(headers, "Content-Security-Policy")).toBeUndefined();
  });

  it("enforce ← Content-Security-Policy", () => {
    const headers = securityHeaders({ dev: false, enforce: true });
    expect(header(headers, "Content-Security-Policy")).toBeDefined();
    expect(header(headers, "Content-Security-Policy-Report-Only")).toBeUndefined();
  });

  it("الـ headers الثابتة", () => {
    const headers = securityHeaders({ dev: false, enforce: false });
    expect(header(headers, "X-Content-Type-Options")).toBe("nosniff");
    expect(header(headers, "Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(header(headers, "Permissions-Policy")).toBe("camera=(), microphone=(), geolocation=()");
  });

  it("HSTS بالإنتاج بس", () => {
    expect(
      header(securityHeaders({ dev: false, enforce: false }), "Strict-Transport-Security"),
    ).toBe("max-age=31536000");
    expect(
      header(securityHeaders({ dev: true, enforce: false }), "Strict-Transport-Security"),
    ).toBeUndefined();
  });
});
