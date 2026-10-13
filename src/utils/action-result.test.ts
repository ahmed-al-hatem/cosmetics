import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { AppError } from "./app-error";
import { toActionResult } from "./action-result";

class OrderLikeError extends AppError<"OUT_OF_STOCK" | "RATE_LIMITED"> {}

afterEach(() => vi.restoreAllMocks());

describe("toActionResult", () => {
  it("AppError ← الكود والتفاصيل", () => {
    const details = { outOfStock: [{ variantId: 1, available: 0 }] };
    expect(toActionResult(new OrderLikeError("OUT_OF_STOCK", details))).toEqual({
      ok: false,
      code: "OUT_OF_STOCK",
      details,
    });
    expect(toActionResult(new OrderLikeError("RATE_LIMITED"))).toEqual({
      ok: false,
      code: "RATE_LIMITED",
    });
  });

  it("ZodError ← INVALID_INPUT + fieldErrors بالمسار المتداخل (أول رسالة لكل حقل)", () => {
    const schema = z.object({
      customer: z.object({ phone: z.string().min(5, "short").regex(/^\+/, "plus") }),
      note: z.string(),
    });
    const parsed = schema.safeParse({ customer: { phone: "1" }, note: 1 });
    expect(parsed.success).toBe(false);
    const result = toActionResult(parsed.error);
    expect(result.code).toBe("INVALID_INPUT");
    expect(result.fieldErrors?.["customer.phone"]).toBe("short");
    expect(Object.keys(result.fieldErrors ?? {}).sort()).toEqual(["customer.phone", "note"]);
    expect(result.details).toBeUndefined();
  });

  it("أي خطأ تاني ← UNKNOWN بدون تسريب الرسالة الأصلية", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const secret = new Error('duplicate key value violates "orders_pkey" postgres://user:pw@host');
    const result = toActionResult(secret);
    expect(result).toEqual({ ok: false, code: "UNKNOWN" });
    expect(JSON.stringify(result)).not.toContain("postgres");
    expect(log).toHaveBeenCalledWith(secret);
  });

  it("قيمة مش Error كمان UNKNOWN", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(toActionResult("boom")).toEqual({ ok: false, code: "UNKNOWN" });
  });
});
