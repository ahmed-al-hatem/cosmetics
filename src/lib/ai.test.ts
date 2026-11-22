import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AiRequestError, completeChat, type AiConnection } from "./ai";

const messages = [{ role: "user" as const, content: "hi" }];

const connection: AiConnection = {
  apiKey: "test-key",
  baseUrl: "https://ai.example.com/v1/openai/",
  model: "test-model",
  fallbackModel: null,
  reasoningEffort: "low",
  timeoutMs: 1000,
  attempts: 2,
};

function reply(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

const ok = () => reply({ choices: [{ message: { content: "نص" }, finish_reason: "stop" }] });

function call(over: Partial<AiConnection> = {}, msgs = messages) {
  return completeChat({
    connection: { ...connection, ...over },
    task: "t",
    messages: msgs,
    maxTokens: 100,
  });
}

beforeEach(() => {
  vi.spyOn(console, "info").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("completeChat", () => {
  it("posts an OpenAI-style request with the connection and returns the trimmed text", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        reply({ choices: [{ message: { content: "  نص  " }, finish_reason: "stop" }] }),
      );
    vi.stubGlobal("fetch", fetchMock);

    await expect(call()).resolves.toBe("نص");
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://ai.example.com/v1/openai/chat/completions");
    expect(init.headers.authorization).toBe("Bearer test-key");
    expect(JSON.parse(init.body)).toMatchObject({
      model: "test-model",
      max_tokens: 100,
      messages,
      reasoning_effort: "low",
    });
  });

  it("leaves reasoning_effort out when the connection has none", async () => {
    const fetchMock = vi.fn().mockResolvedValue(ok());
    vi.stubGlobal("fetch", fetchMock);
    await call({ reasoningEffort: null });
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).not.toHaveProperty("reasoning_effort");
  });

  it("logs metadata without the prompt, the reply or the key", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(reply({ choices: [{ message: { content: "secret reply" } }] })),
    );
    await call({}, [{ role: "user", content: "secret prompt" }]);
    const logged = vi.mocked(console.info).mock.calls.flat().join(" ");
    expect(logged).toContain('"task":"t"');
    expect(logged).not.toContain("secret");
    expect(logged).not.toContain("test-key");
  });

  it("refuses a reply cut at max_tokens instead of returning half a text, without retrying", async () => {
    const cut = vi
      .fn()
      .mockResolvedValue(
        reply({ choices: [{ message: { content: "نص" }, finish_reason: "length" }] }),
      );
    vi.stubGlobal("fetch", cut);
    await expect(call()).rejects.toMatchObject({ reason: "truncated" });
    expect(cut).toHaveBeenCalledTimes(1);
  });

  it("maps a 404 to model_not_found without retrying", async () => {
    const missing = vi.fn().mockResolvedValue(reply({ error: { code: 404 } }, 404));
    vi.stubGlobal("fetch", missing);
    await expect(call({ fallbackModel: "other" })).rejects.toMatchObject({
      reason: "model_not_found",
    });
    expect(missing).toHaveBeenCalledTimes(1);
  });

  it("maps errors: 401 → failed (no retry), 429/503 → busy, empty → AiRequestError", async () => {
    const bad = vi.fn().mockResolvedValue(reply({}, 401));
    vi.stubGlobal("fetch", bad);
    await expect(call()).rejects.toMatchObject({ reason: "failed" });
    expect(bad).toHaveBeenCalledTimes(1);

    for (const status of [429, 503]) {
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue(reply({}, status)));
      await expect(call()).rejects.toMatchObject({ reason: "rate_limited" });
    }
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(reply({ choices: [{ message: { content: "" } }] })),
    );
    await expect(call()).rejects.toBeInstanceOf(AiRequestError);
  });
});

describe("completeChat retry", () => {
  it("retries once after a stuck request and returns the second reply", async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new DOMException("t", "TimeoutError"))
      .mockResolvedValueOnce(ok());
    vi.stubGlobal("fetch", fetchMock);
    await expect(call()).resolves.toBe("نص");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const attempts = vi
      .mocked(console.info)
      .mock.calls.map((c) => JSON.parse(String(c[0])).attempt);
    expect(attempts).toEqual([1, 2]);
  });

  it("sends the retry to the fallback model", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(reply({}, 503)).mockResolvedValueOnce(ok());
    vi.stubGlobal("fetch", fetchMock);
    await expect(call({ fallbackModel: "backup-model" })).resolves.toBe("نص");
    const models = fetchMock.mock.calls.map(([, init]) => JSON.parse(init.body).model);
    expect(models).toEqual(["test-model", "backup-model"]);
  });

  it("does not retry when attempts is 1, and gives up after two otherwise", async () => {
    const once = vi.fn().mockRejectedValue(new DOMException("t", "TimeoutError"));
    vi.stubGlobal("fetch", once);
    await expect(call({ attempts: 1 })).rejects.toMatchObject({ reason: "timeout" });
    expect(once).toHaveBeenCalledTimes(1);

    const twice = vi.fn().mockRejectedValue(new DOMException("t", "TimeoutError"));
    vi.stubGlobal("fetch", twice);
    await expect(call()).rejects.toMatchObject({ reason: "timeout" });
    expect(twice).toHaveBeenCalledTimes(2);
  });
});

describe("aiEnvConnection", () => {
  it("reads the AI_* variables, empty ones as missing", async () => {
    vi.resetModules();
    vi.stubEnv("AI_API_KEY", "k");
    vi.stubEnv("AI_BASE_URL", "https://ai.example.com");
    vi.stubEnv("AI_MODEL", "");
    vi.stubEnv("AI_FALLBACK_MODEL", "fb");
    vi.stubEnv("AI_REASONING_EFFORT", "low");
    const fresh = await import("./ai");
    expect(fresh.aiEnvConnection()).toEqual({
      apiKey: "k",
      baseUrl: "https://ai.example.com",
      model: undefined,
      fallbackModel: "fb",
      reasoningEffort: "low",
    });
  });
});
