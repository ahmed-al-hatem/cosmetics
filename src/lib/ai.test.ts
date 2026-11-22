import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AiRequestError, completeChat, isAiConfigured } from "./ai";

const messages = [{ role: "user" as const, content: "hi" }];

function reply(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("completeChat", () => {
  beforeEach(() => {
    vi.stubEnv("AI_API_KEY", "test-key");
    vi.stubEnv("AI_BASE_URL", "https://ai.example.com/v1/openai/");
    vi.stubEnv("AI_MODEL", "test-model");
    vi.stubEnv("AI_REASONING_EFFORT", "low");
    vi.spyOn(console, "info").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("posts an OpenAI-style request and returns the trimmed text", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        reply({ choices: [{ message: { content: "  نص  " }, finish_reason: "stop" }] }),
      );
    vi.stubGlobal("fetch", fetchMock);

    await expect(completeChat({ task: "t", messages, maxTokens: 100 })).resolves.toBe("نص");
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

  it("logs metadata without the prompt or the reply", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(reply({ choices: [{ message: { content: "secret reply" } }] })),
    );
    await completeChat({
      task: "t",
      messages: [{ role: "user", content: "secret prompt" }],
      maxTokens: 10,
    });
    const logged = vi.mocked(console.info).mock.calls.flat().join(" ");
    expect(logged).toContain('"task":"t"');
    expect(logged).not.toContain("secret");
  });

  it.each([
    [429, "rate_limited"],
    [500, "failed"],
    [401, "failed"],
  ])("maps HTTP %i to %s", async (status, reason) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(reply({ error: "x" }, status)));
    await expect(completeChat({ task: "t", messages, maxTokens: 10 })).rejects.toMatchObject({
      reason,
    });
  });

  it("refuses a reply cut at max_tokens instead of returning half a text", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        reply({
          choices: [{ message: { content: "ضعي بضع قطرات والنظ" }, finish_reason: "length" }],
        }),
      ),
    );
    await expect(completeChat({ task: "t", messages, maxTokens: 10 })).rejects.toMatchObject({
      reason: "truncated",
    });
  });

  it("maps a timeout and an empty reply", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new DOMException("t", "TimeoutError")));
    await expect(completeChat({ task: "t", messages, maxTokens: 10 })).rejects.toMatchObject({
      reason: "timeout",
    });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(reply({ choices: [{ message: { content: "" } }] })),
    );
    await expect(completeChat({ task: "t", messages, maxTokens: 10 })).rejects.toBeInstanceOf(
      AiRequestError,
    );
  });
});

describe("completeChat retry", () => {
  beforeEach(() => {
    vi.stubEnv("AI_API_KEY", "test-key");
    vi.stubEnv("AI_BASE_URL", "https://ai.example.com/v1");
    vi.stubEnv("AI_MODEL", "test-model");
    vi.spyOn(console, "info").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const ok = () => reply({ choices: [{ message: { content: "نص" }, finish_reason: "stop" }] });

  it("retries once after a stuck request and returns the second reply", async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new DOMException("t", "TimeoutError"))
      .mockResolvedValueOnce(ok());
    vi.stubGlobal("fetch", fetchMock);
    await expect(completeChat({ task: "t", messages, maxTokens: 10 })).resolves.toBe("نص");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const attempts = vi
      .mocked(console.info)
      .mock.calls.map((c) => JSON.parse(String(c[0])).attempt);
    expect(attempts).toEqual([1, 2]);
  });

  it("retries a 5xx and a 429, but not a 400 or a cut-off reply", async () => {
    for (const status of [500, 429]) {
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(reply({}, status))
        .mockResolvedValueOnce(ok());
      vi.stubGlobal("fetch", fetchMock);
      await expect(completeChat({ task: "t", messages, maxTokens: 10 })).resolves.toBe("نص");
      expect(fetchMock).toHaveBeenCalledTimes(2);
    }
    const bad = vi.fn().mockResolvedValue(reply({}, 400));
    vi.stubGlobal("fetch", bad);
    await expect(completeChat({ task: "t", messages, maxTokens: 10 })).rejects.toMatchObject({
      reason: "failed",
    });
    expect(bad).toHaveBeenCalledTimes(1);
    const cut = vi
      .fn()
      .mockResolvedValue(
        reply({ choices: [{ message: { content: "نص" }, finish_reason: "length" }] }),
      );
    vi.stubGlobal("fetch", cut);
    await expect(completeChat({ task: "t", messages, maxTokens: 10 })).rejects.toMatchObject({
      reason: "truncated",
    });
    expect(cut).toHaveBeenCalledTimes(1);
  });

  it("sends the retry to AI_FALLBACK_MODEL and reports a 503 as busy", async () => {
    vi.resetModules();
    vi.stubEnv("AI_FALLBACK_MODEL", "backup-model");
    const fresh = await import("./ai");
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(reply({ error: { code: 503 } }, 503))
      .mockResolvedValueOnce(ok());
    vi.stubGlobal("fetch", fetchMock);
    await expect(fresh.completeChat({ task: "t", messages, maxTokens: 10 })).resolves.toBe("نص");
    const models = fetchMock.mock.calls.map(([, init]) => JSON.parse(init.body).model);
    expect(models).toEqual(["test-model", "backup-model"]);

    fetchMock.mockReset().mockResolvedValue(reply({}, 503));
    await expect(fresh.completeChat({ task: "t", messages, maxTokens: 10 })).rejects.toMatchObject({
      reason: "rate_limited",
    });
  });

  it("gives up after two failed attempts with the last reason", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new DOMException("t", "TimeoutError"));
    vi.stubGlobal("fetch", fetchMock);
    await expect(completeChat({ task: "t", messages, maxTokens: 10 })).rejects.toMatchObject({
      reason: "timeout",
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe("isAiConfigured", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("needs all three variables (an empty one counts as missing)", async () => {
    // قيم env.ts مكاشة لكل مفتاح — نسخة جديدة من الموديولات
    vi.resetModules();
    vi.stubEnv("AI_API_KEY", "k");
    vi.stubEnv("AI_BASE_URL", "https://ai.example.com");
    vi.stubEnv("AI_MODEL", "");
    const fresh = await import("./ai");
    expect(fresh.isAiConfigured()).toBe(false);
    expect(isAiConfigured).toBeTypeOf("function");
  });
});
