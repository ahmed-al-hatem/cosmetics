import { describe, expect, it } from "vitest";
import { isActiveAdmin } from "./roles";

describe("isActiveAdmin", () => {
  it.each([
    [{ role: "admin", banned: false }, true],
    [{ role: "admin", banned: null }, true],
    [{ role: "admin" }, true],
    [{ role: "admin", banned: true }, false],
    [{ role: "customer", banned: false }, false],
    [{ role: null }, false],
    [null, false],
  ])("%j ← %s", (user, expected) => {
    expect(isActiveAdmin(user)).toBe(expected);
  });
});
