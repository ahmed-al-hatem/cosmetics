import { beforeEach, describe, expect, it, vi } from "vitest";

const revalidatePath = vi.fn();
vi.mock("next/cache", () => ({ revalidatePath }));

const { revalidateAllPages, revalidateLocalePath } = await import("./revalidate");
const { routing } = await import("./routing");

beforeEach(() => revalidatePath.mockClear());

describe("revalidateLocalePath", () => {
  it("بيضيف اللغة للمسار الداخلي (وجهة الـ rewrite تبع next-intl)، لكل لغة مفعّلة", () => {
    revalidateLocalePath("/order/abc");
    expect(revalidatePath.mock.calls).toEqual(routing.locales.map((l) => [`/${l}/order/abc`]));
  });

  it("الرئيسية ← /<locale> بدون / بالآخر", () => {
    revalidateLocalePath("/");
    expect(revalidatePath.mock.calls).toEqual(routing.locales.map((l) => [`/${l}`]));
  });
});

describe("revalidateAllPages", () => {
  it("الـ root layout", () => {
    revalidateAllPages();
    expect(revalidatePath.mock.calls).toEqual([["/", "layout"]]);
  });
});
