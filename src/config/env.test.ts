import { describe, expect, it } from "vitest";
import { z } from "zod";
import { booleanFlag, createEnv, emailSender, originList, r2AccountId, siteUrl } from "./env";

const R2_ID = "0123456789abcdef0123456789abcdef";

describe("r2AccountId", () => {
  it("accepts 32 hex chars", () => {
    expect(r2AccountId.safeParse(R2_ID).success).toBe(true);
  });

  it.each([
    ["full S3 URL", `https://${R2_ID}.r2.cloudflarestorage.com`],
    ["too short", R2_ID.slice(1)],
    ["uppercase", R2_ID.toUpperCase()],
  ])("rejects %s", (_, value) => {
    expect(r2AccountId.safeParse(value).success).toBe(false);
  });
});

describe("siteUrl", () => {
  it("accepts https and strips the trailing slash", () => {
    expect(siteUrl.parse("https://shop.example.com/")).toBe("https://shop.example.com");
  });

  it.each(["http://localhost:3000", "http://127.0.0.1:3000"])("accepts %s", (value) => {
    expect(siteUrl.safeParse(value).success).toBe(true);
  });

  it.each(["http://shop.example.com", "ftp://localhost", "shop.example.com", "not a url"])(
    "rejects %s",
    (value) => {
      expect(siteUrl.safeParse(value).success).toBe(false);
    },
  );
});

describe("createEnv", () => {
  const shape = {
    R2_ACCOUNT_ID: r2AccountId,
    SITE: siteUrl,
    TOKEN: z.string().optional(),
  };

  it("validates lazily, per key", () => {
    const { env } = createEnv(shape, () => ({ R2_ACCOUNT_ID: "bad", SITE: "https://a.com" }));
    expect(env.SITE).toBe("https://a.com");
    expect(() => env.R2_ACCOUNT_ID).toThrow(/R2_ACCOUNT_ID/);
  });

  it("never puts the value in the error message", () => {
    // رابط http لدومين حقيقي: غلط لـ R2_ACCOUNT_ID ولـ SITE
    const secret = "http://deadbeefsecret.r2.cloudflarestorage.com";
    const { env, assertAll } = createEnv(shape, () => ({ R2_ACCOUNT_ID: secret, SITE: secret }));
    for (const fn of [() => env.R2_ACCOUNT_ID, () => env.SITE, assertAll]) {
      let message = "";
      try {
        fn();
      } catch (e) {
        message = (e as Error).message;
      }
      expect(message).not.toBe("");
      expect(message).not.toContain("deadbeefsecret");
    }
  });

  it("reports a missing required var by name", () => {
    const { env } = createEnv(shape, () => ({}));
    expect(() => env.SITE).toThrow("Missing environment variable SITE");
  });

  it("treats empty strings as unset", () => {
    const { env } = createEnv(shape, () => ({ SITE: "  ", TOKEN: "" }));
    expect(() => env.SITE).toThrow(/Missing/);
    expect(env.TOKEN).toBeUndefined();
  });

  it("optional(): missing or empty ← undefined, present ← validated", () => {
    const { optional } = createEnv(shape, () => ({ SITE: "https://a.com/", R2_ACCOUNT_ID: " " }));
    expect(optional("SITE")).toBe("https://a.com");
    expect(optional("R2_ACCOUNT_ID")).toBeUndefined();
    expect(optional("TOKEN")).toBeUndefined();
  });

  it("optional(): an invalid value still throws", () => {
    const { optional } = createEnv(shape, () => ({ SITE: "http://example.com" }));
    expect(() => optional("SITE")).toThrow(/Invalid environment variable SITE/);
  });

  it("caches the parsed value", () => {
    const source: Record<string, string> = { SITE: "https://a.com" };
    const { env } = createEnv(shape, () => source);
    expect(env.SITE).toBe("https://a.com");
    source.SITE = "https://b.com";
    expect(env.SITE).toBe("https://a.com");
  });

  it("assertAll lists every bad var at once", () => {
    const { assertAll } = createEnv(shape, () => ({ R2_ACCOUNT_ID: "bad" }));
    expect(assertAll).toThrow(/R2_ACCOUNT_ID[\s\S]*SITE/);
  });

  it("assertAll passes when everything is valid", () => {
    const { assertAll } = createEnv(shape, () => ({ R2_ACCOUNT_ID: R2_ID, SITE: "https://a.com" }));
    expect(assertAll).not.toThrow();
  });
});

describe("originList", () => {
  it("missing ← []", () => {
    expect(originList.parse(undefined)).toEqual([]);
  });

  it("splits, trims, drops empty entries and trailing slashes", () => {
    expect(originList.parse(" https://a.com/ ,, https://www.a.com ,")).toEqual([
      "https://a.com",
      "https://www.a.com",
    ]);
  });

  it("rejects a non-https origin without echoing it", () => {
    const { env } = createEnv({ ORIGINS: originList }, () => ({
      ORIGINS: "https://a.com,http://evilsecret.com",
    }));
    expect(() => env.ORIGINS).toThrow(/Invalid environment variable ORIGINS/);
    expect(() => env.ORIGINS).not.toThrow(/evilsecret/);
  });
});

describe("booleanFlag", () => {
  it.each([
    [undefined, false],
    ["false", false],
    ["true", true],
  ])("%s ← %s", (value, expected) => {
    expect(booleanFlag.parse(value)).toBe(expected);
  });

  it.each(["yes", "1", "TRUE"])("rejects %s", (value) => {
    expect(booleanFlag.safeParse(value).success).toBe(false);
  });
});

describe("emailSender", () => {
  it.each(["no-reply@example.com", "SAM Kozmetik <no-reply@example.com>"])("✓ %s", (value) => {
    expect(emailSender.safeParse(value).success).toBe(true);
  });

  it.each(["example.com", "SAM <no-reply>", "a b@example.com", "<x@y.com"])("✗ %s", (value) => {
    expect(emailSender.safeParse(value).success).toBe(false);
  });
});
