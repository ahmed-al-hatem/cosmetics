import { describe, expect, it } from "vitest";
import { isTrackingToken, parseOrderNumber } from "./track";

describe("parseOrderNumber", () => {
  it.each([
    ["10482", 10482],
    ["#10482", 10482],
    ["SK-10482", 10482],
    ["sk-10482", 10482],
    ["SK10482", 10482],
    [" 10 482 ", 10482],
    ["# 7", 7],
  ])("%s ← %d", (raw, expected) => {
    expect(parseOrderNumber(raw)).toBe(expected);
  });

  it.each(["", "0", "SK-", "abc", "10482x", "1234567890", "١٠٤٨٢", "SK--#1"])(
    "%s ← null",
    (raw) => {
      expect(parseOrderNumber(raw)).toBeNull();
    },
  );
});

describe("isTrackingToken", () => {
  it("بيقبل شكل base64url", () => {
    expect(isTrackingToken("AbCdEf0123456789_-AbCdEf01234567")).toBe(true);
  });

  it.each([null, 1, "", "short", "has space in it 123456", "a".repeat(65), "x/../y1234567890123"])(
    "بيرفض %s",
    (v) => {
      expect(isTrackingToken(v)).toBe(false);
    },
  );
});
