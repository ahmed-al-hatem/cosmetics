import { describe, expect, it } from "vitest";
import {
  countryFromHeaders,
  currencyScript,
  CURRENCY_STYLE_ID,
  readCookie,
  resolveCurrency,
  USD_CSS,
} from "./currency";

describe("resolveCurrency", () => {
  it("اختيار الزائر أولاً", () => {
    expect(resolveCurrency("USD", "TR", "TRY")).toBe("USD");
    expect(resolveCurrency("TRY", "DE", "USD")).toBe("TRY");
  });

  it("بدون اختيار: تركيا أو بلد مجهول ← ₺، غير هيك ← الإعداد", () => {
    expect(resolveCurrency(null, "TR", "USD")).toBe("TRY");
    expect(resolveCurrency(null, null, "USD")).toBe("TRY");
    expect(resolveCurrency(null, "DE", "USD")).toBe("USD");
    expect(resolveCurrency(null, "DE", "TRY")).toBe("TRY");
  });

  it("قيمة كوكي غريبة ← كأنه ما في اختيار", () => {
    expect(resolveCurrency("EUR", "DE", "USD")).toBe("USD");
  });
});

describe("readCookie", () => {
  it("بيلاقي القيمة بين كوكيز تانية", () => {
    expect(readCookie("a=1; currency=USD; country=DE", "currency")).toBe("USD");
    expect(readCookie("a=1", "currency")).toBeNull();
    expect(readCookie("xcurrency=USD", "currency")).toBeNull();
  });
});

describe("countryFromHeaders", () => {
  it("Vercel ثم Cloudflare، و XX = مجهول", () => {
    expect(countryFromHeaders(new Headers({ "x-vercel-ip-country": "tr" }))).toBe("TR");
    expect(countryFromHeaders(new Headers({ "cf-ipcountry": "DE" }))).toBe("DE");
    expect(countryFromHeaders(new Headers({ "cf-ipcountry": "XX" }))).toBeNull();
    expect(countryFromHeaders(new Headers())).toBeNull();
  });
});

/** السكربت الـ inline نسخة مستقلة من المنطق — لازم يعطي نفس نتيجة resolveCurrency */
describe("currencyScript", () => {
  function run(cookie: string, defaultOther: "TRY" | "USD") {
    const head: { id: string; textContent: string }[] = [];
    const document = {
      cookie,
      getElementById: (id: string) => head.find((el) => el.id === id) ?? null,
      createElement: () => ({ id: "", textContent: "" }),
      head: { appendChild: (el: { id: string; textContent: string }) => head.push(el) },
    };
    new Function("document", currencyScript(defaultOther))(document);
    return head;
  }

  const cases: [string, "TRY" | "USD"][] = [
    ["", "USD"],
    ["country=TR", "USD"],
    ["country=DE", "USD"],
    ["country=DE", "TRY"],
    ["currency=USD; country=TR", "TRY"],
    ["currency=TRY; country=DE", "USD"],
    ["currency=EUR; country=DE", "USD"],
  ];

  it.each(cases)("%s (افتراضي غير تركيا %s)", (cookie, defaultOther) => {
    const expected = resolveCurrency(
      readCookie(cookie, "currency"),
      readCookie(cookie, "country"),
      defaultOther,
    );
    const head = run(cookie, defaultOther);
    if (expected === "USD") {
      expect(head).toEqual([{ id: CURRENCY_STYLE_ID, textContent: USD_CSS }]);
    } else {
      expect(head).toEqual([]);
    }
  });
});
