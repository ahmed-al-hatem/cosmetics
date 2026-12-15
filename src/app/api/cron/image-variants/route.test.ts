import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "./route";

const fill = vi.hoisted(() => vi.fn());
vi.mock("@/config/env", () => ({ serverEnv: { CRON_SECRET: "test-cron-secret-0123456789" } }));
vi.mock("@/features/catalog/server/variant-fill", () => ({ fillMissingVariants: fill }));

const URL_BASE = "https://store.test/api/cron/image-variants";
const call = (query = "", auth?: string) =>
  GET(new Request(URL_BASE + query, { headers: auth ? { authorization: auth } : {} }));
const GOOD = "Bearer test-cron-secret-0123456789";

beforeEach(() => {
  fill.mockReset();
  fill.mockResolvedValue({ processed: 0, remaining: false });
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("GET /api/cron/image-variants", () => {
  it("بدون header ← 401 وما في قراءة ولا كتابة", async () => {
    const res = await call();
    expect(res.status).toBe(401);
    expect(fill).not.toHaveBeenCalled();
  });

  it("سر غلط ← 401", async () => {
    const res = await call("", "Bearer wrong-secret-0000000000000");
    expect(res.status).toBe(401);
    expect(fill).not.toHaveBeenCalled();
  });

  it("سر صح ← 200 مع الملخص", async () => {
    const res = await call("", GOOD);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ processed: 0, remaining: false });
    expect(fill).toHaveBeenCalledWith({ dryRun: false });
  });

  it("?dryRun=1 بيوصل للدالة", async () => {
    await call("?dryRun=1", GOOD);
    expect(fill).toHaveBeenCalledWith({ dryRun: true });
  });

  it("ما قدر يبلّش ← 500 بدون تفاصيل", async () => {
    fill.mockRejectedValue(new Error("db down"));
    const res = await call("", GOOD);
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "failed" });
  });
});
