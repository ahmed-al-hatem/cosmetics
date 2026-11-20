import { describe, expect, it } from "vitest";
import { buildResetPasswordEmail } from "./reset-password-email";

describe("buildResetPasswordEmail", () => {
  const url = "https://shop.example/api/auth/reset-password/abc?callbackURL=%2Freset-password";

  it("الرابط بالنص والـ HTML، والعنوان فيه اسم المتجر", () => {
    const email = buildResetPasswordEmail({ to: "a@b.com", name: "أحمد", url });
    expect(email.to).toBe("a@b.com");
    expect(email.subject).toContain("SAM Kozmetik");
    expect(email.text).toContain(url);
    expect(email.html).toContain('dir="rtl"');
    expect(email.html).toContain("callbackURL=%2Freset-password");
    expect(email.text).toContain("أحمد");
  });

  it("اسم الزبون بيتهرّب بالـ HTML", () => {
    const email = buildResetPasswordEmail({ to: "a@b.com", name: '<img src=x onerror="1">', url });
    expect(email.html).not.toContain("<img");
    expect(email.html).toContain("&lt;img");
  });
});
