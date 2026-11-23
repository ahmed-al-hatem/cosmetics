import { globSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import ar from "../../messages/ar.json";
import { COMMON_ERROR_CODES } from "@/utils/action-result";
import {
  ORDER_ERROR_CODES,
  TRACK_ERROR_CODES,
  TRANSITION_ERROR_CODES,
} from "@/features/orders/errors";
import { RECEIPT_ERROR_CODES } from "@/features/payments/errors";
import { AUTH_ERROR_CODES } from "@/features/auth/errors";
import { SHIPPING_ERROR_CODES } from "@/features/shipping/errors";
import {
  BRAND_ERROR_CODES,
  CATEGORY_ERROR_CODES,
  IMAGE_ERROR_CODES,
  IMPORT_ERROR_CODES,
  AI_COPY_ERROR_CODES,
  PRODUCT_ERROR_CODES,
} from "@/features/catalog/errors";
import { ACCOUNT_ERROR_CODES } from "@/features/account/errors";
import { INVENTORY_ERROR_CODES } from "@/features/inventory/errors";
import { SETTINGS_ERROR_CODES } from "@/features/settings/errors";
import { AI_SETTINGS_ERROR_CODES } from "@/features/ai/errors";
import { CONTENT_ERROR_CODES } from "@/features/content/errors";

/** كل كود ممكن يوصل للواجهة لازم إله رسالة عربية */
const ALL_CODES = [
  ...COMMON_ERROR_CODES,
  ...ORDER_ERROR_CODES,
  ...TRANSITION_ERROR_CODES,
  ...TRACK_ERROR_CODES,
  ...RECEIPT_ERROR_CODES,
  ...AUTH_ERROR_CODES,
  ...IMAGE_ERROR_CODES,
  ...PRODUCT_ERROR_CODES,
  ...CATEGORY_ERROR_CODES,
  ...BRAND_ERROR_CODES,
  ...IMPORT_ERROR_CODES,
  ...AI_COPY_ERROR_CODES,
  ...ACCOUNT_ERROR_CODES,
  ...SHIPPING_ERROR_CODES,
  ...INVENTORY_ERROR_CODES,
  ...SETTINGS_ERROR_CODES,
  ...AI_SETTINGS_ERROR_CODES,
  ...CONTENT_ERROR_CODES,
];

const errors: Record<string, string> = ar.errors;
const validation: Record<string, string> = ar.validation;

describe("messages/ar.json", () => {
  it.each([...new Set(ALL_CODES)])("errors.%s موجود", (code) => {
    expect(errors[code]?.trim()).toBeTruthy();
  });

  it("ما في مفاتيح errors زيادة (كود انحذف)", () => {
    expect(Object.keys(errors).filter((k) => !ALL_CODES.includes(k as never))).toEqual([]);
  });

  it("كل رسالة Zod مخصصة (مفتاح snake_case بالـ schemas) إلها validation.*", () => {
    // كل schemas.ts — ملف جديد بيدخل لحاله
    const files = globSync("src/features/*/schemas.ts");
    expect(files.length).toBeGreaterThanOrEqual(4);
    const sources = files.map((f) => readFileSync(f, "utf8"));
    const keys = new Set(
      sources.flatMap((s) => [...s.matchAll(/["'](invalid_[a-z_]+)["']/g)].map((m) => m[1]!)),
    );
    expect(keys.size).toBeGreaterThan(0);
    for (const key of keys) expect(validation[key]?.trim(), key).toBeTruthy();
  });
});
