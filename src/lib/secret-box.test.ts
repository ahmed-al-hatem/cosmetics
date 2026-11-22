import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const SECRET_A = "a".repeat(40);
const SECRET_B = "b".repeat(40);

async function freshBox(secret: string) {
  vi.resetModules();
  vi.stubEnv("BETTER_AUTH_SECRET", secret);
  return import("./secret-box");
}

describe("secret-box", () => {
  beforeEach(() => vi.unstubAllEnvs());
  afterEach(() => vi.unstubAllEnvs());

  it("round-trips a secret and never stores it in clear", async () => {
    const { sealSecret, openSecret } = await freshBox(SECRET_A);
    const sealed = sealSecret("AIzaSy-secret-key-123");
    expect(sealed.startsWith("v1.")).toBe(true);
    expect(sealed).not.toContain("secret-key");
    expect(openSecret(sealed)).toBe("AIzaSy-secret-key-123");
  });

  it("uses a fresh IV each time", async () => {
    const { sealSecret } = await freshBox(SECRET_A);
    expect(sealSecret("same")).not.toBe(sealSecret("same"));
  });

  it("returns null for tampering, a bad format or another BETTER_AUTH_SECRET", async () => {
    const a = await freshBox(SECRET_A);
    const sealed = a.sealSecret("key");
    const parts = sealed.split(".");
    parts[3] = Buffer.from("other").toString("base64url");
    expect(a.openSecret(parts.join("."))).toBeNull();
    expect(a.openSecret("not-a-sealed-value")).toBeNull();

    const b = await freshBox(SECRET_B);
    expect(b.openSecret(sealed)).toBeNull();
  });
});
