import { describe, expect, it } from "vitest";
import { AI_DEFAULTS, parseBlockedTerms, resolveAi, withAiDefaults } from "./config";

const env = {
  apiKey: "env-key",
  baseUrl: "https://env.example/v1",
  model: "env-model",
  fallbackModel: "env-fallback",
  reasoningEffort: "low" as const,
};

describe("resolveAi", () => {
  it("falls back to the environment field by field", () => {
    const r = resolveAi(AI_DEFAULTS, env, null);
    expect(r.connection).toEqual({
      apiKey: "env-key",
      baseUrl: "https://env.example/v1",
      model: "env-model",
      fallbackModel: "env-fallback",
      reasoningEffort: "low",
      timeoutMs: 35_000,
      attempts: 2,
    });
    expect(Object.values(r.sources)).toEqual(["env", "env", "env", "env", "env"]);
  });

  it("lets the panel override single fields and the key", () => {
    const r = resolveAi(
      { ...AI_DEFAULTS, model: "panel-model", retry: false, timeoutSec: 20 },
      env,
      "panel-key",
    );
    expect(r.connection).toMatchObject({
      apiKey: "panel-key",
      model: "panel-model",
      baseUrl: "https://env.example/v1",
      timeoutMs: 20_000,
      attempts: 1,
    });
    expect(r.sources).toMatchObject({ apiKey: "panel", model: "panel", baseUrl: "env" });
  });

  it("has no connection while the key, link or model is missing anywhere", () => {
    const r = resolveAi(AI_DEFAULTS, { ...env, apiKey: "" }, null);
    expect(r.connection).toBeNull();
    expect(r.sources.apiKey).toBe("none");
  });

  it("keeps the panel's enabled switch apart from the connection", () => {
    expect(resolveAi({ ...AI_DEFAULTS, enabled: false }, env, null).enabled).toBe(false);
  });
});

describe("withAiDefaults", () => {
  it("fills fields missing from an old row", () => {
    expect(withAiDefaults({ model: "m" })).toEqual({ ...AI_DEFAULTS, model: "m" });
    expect(withAiDefaults(null)).toEqual(AI_DEFAULTS);
  });
});

describe("parseBlockedTerms", () => {
  it("splits on commas (Latin or Arabic) and lines, trims and drops duplicates", () => {
    expect(parseBlockedTerms("رخيص، أصلي 100%\n رخيص ,  , best  price")).toEqual([
      "رخيص",
      "أصلي 100%",
      "best price",
    ]);
  });
});
