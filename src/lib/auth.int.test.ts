import { randomInt, randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { and, eq, like, or } from "drizzle-orm";
import { serverEnv } from "@/config/env";
import { db } from "@/db";
import { rateLimits, sessions, users, verifications } from "@/db/schema";
import { auth } from "./auth";

/**
 * عبر auth.handler (متل /api/auth/[...all]) لأن الـ rate limit بيشتغل بس هناك، مش بـ auth.api.
 * كل اختبار بـ IP جديد (198.18.0.0/15 — مدى اختبار) حتى الـ retry وال runs السابقة ما يتداخلوا.
 */
const usedIps: string[] = [];
const userIds: string[] = [];

function freshIp() {
  const ip = `198.${randomInt(18, 20)}.${randomInt(0, 256)}.${randomInt(1, 255)}`;
  usedIps.push(ip);
  return ip;
}

function post(path: string, ip: string, body: unknown) {
  return auth.handler(
    new Request(`${serverEnv.BETTER_AUTH_URL}/api/auth${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: serverEnv.BETTER_AUTH_URL,
        "x-forwarded-for": ip,
      },
      body: JSON.stringify(body),
    }),
  );
}

afterAll(async () => {
  if (usedIps.length) {
    await db.delete(rateLimits).where(or(...usedIps.map((ip) => like(rateLimits.key, `${ip}|%`))));
  }
  // sessions و accounts بيتحذفوا بالـ cascade
  for (const id of userIds) await db.delete(users).where(eq(users.id, id));
});

describe("Better Auth rate limit (database)", () => {
  it("/sign-in/email: 5 محاولات بـ 10 دقايق، السادسة ← 429", async () => {
    const ip = freshIp();
    const body = { email: `nobody-${randomUUID()}@test.local`, password: "wrong-password" };

    for (let i = 0; i < 5; i++) {
      expect((await post("/sign-in/email", ip, body)).status).toBe(401);
    }
    const blocked = await post("/sign-in/email", ip, body);
    expect(blocked.status).toBe(429);
    const retryAfter = Number(blocked.headers.get("X-Retry-After"));
    expect(retryAfter).toBeGreaterThan(0);
    expect(retryAfter).toBeLessThanOrEqual(600);

    // مخزّن بالـ DB بمفتاح الـ IP (مش bucket مشترك)
    const [row] = await db
      .select()
      .from(rateLimits)
      .where(eq(rateLimits.key, `${ip}|/sign-in/email`));
    expect(row?.count).toBe(5);
  });

  it("IP تاني ما بيتأثر", async () => {
    const res = await post("/sign-in/email", freshIp(), {
      email: `nobody-${randomUUID()}@test.local`,
      password: "wrong-password",
    });
    expect(res.status).toBe(401);
  });
});

async function trackUser(email: string) {
  const [user] = await db.select().from(users).where(eq(users.email, email));
  if (user) userIds.push(user.id);
  return user;
}

describe("حساب الزبون (sign-up)", () => {
  it("/sign-up/email: 5 حسابات بـ 10 دقايق لكل IP، السادس ← 429", async () => {
    const ip = freshIp();
    for (let i = 0; i < 5; i++) {
      const email = `signup-${randomUUID()}@test.local`;
      const res = await post("/sign-up/email", ip, { email, password: "password-123", name: "S" });
      expect(res.status).toBe(200);
      await trackUser(email);
    }
    const email = `signup-${randomUUID()}@test.local`;
    const blocked = await post("/sign-up/email", ip, {
      email,
      password: "password-123",
      name: "S",
    });
    expect(blocked.status).toBe(429);
    expect(await trackUser(email)).toBeUndefined();
  });

  it("الدور دايماً customer، والهاتف ما بينكتب من التسجيل", async () => {
    const email = `role-${randomUUID()}@test.local`;
    await post("/sign-up/email", freshIp(), {
      email,
      password: "password-123",
      name: "Role Test",
      role: "admin",
      phone: "+905551234567",
    });
    const user = await trackUser(email);
    // إما مرفوض (حقل ممنوع) أو انعمل بدون القيم الممنوعة — المهم ما في أدمن ولا هاتف
    if (user) expect(user).toMatchObject({ role: "customer", phone: null });
  });

  it("كلمة السر أقل من 8 ← مرفوضة", async () => {
    const email = `short-${randomUUID()}@test.local`;
    const res = await post("/sign-up/email", freshIp(), { email, password: "1234567", name: "S" });
    expect(res.status).toBe(400);
    expect(await trackUser(email)).toBeUndefined();
  });
});

describe("استرجاع كلمة السر", () => {
  it("نفس الرد لإيميل مش مسجّل؛ 3 طلبات بـ 10 دقايق لكل IP، الرابع ← 429", async () => {
    const ip = freshIp();
    const body = { email: `nobody-${randomUUID()}@test.local`, redirectTo: "/reset-password" };
    for (let i = 0; i < 3; i++) {
      const res = await post("/request-password-reset", ip, body);
      expect(res.status).toBe(200);
      expect(await res.json()).toMatchObject({ status: true });
    }
    expect((await post("/request-password-reset", ip, body)).status).toBe(429);
  });

  it("التوكن بيغيّر كلمة السر مرة وحدة، وبيمسح الجلسات القديمة", async () => {
    const email = `reset-${randomUUID()}@test.local`;
    const signUp = await post("/sign-up/email", freshIp(), {
      email,
      password: "old-password-1",
      name: "Reset Test",
    });
    expect(signUp.status).toBe(200);
    const user = (await trackUser(email))!;

    const req = await post("/request-password-reset", freshIp(), {
      email,
      redirectTo: "/reset-password",
    });
    expect(req.status).toBe(200);
    // sendResetPassword بيشتغل بالخلفية — التوكن بالـ DB قبل الرد
    const [verification] = await db
      .select()
      .from(verifications)
      .where(
        and(eq(verifications.value, user.id), like(verifications.identifier, "reset-password:%")),
      );
    const token = verification!.identifier.slice("reset-password:".length);

    const reset = await post("/reset-password", freshIp(), {
      token,
      newPassword: "new-password-1",
    });
    expect(reset.status).toBe(200);
    expect(await db.select().from(sessions).where(eq(sessions.userId, user.id))).toEqual([]);

    // التوكن ما بينستعمل مرتين
    const again = await post("/reset-password", freshIp(), { token, newPassword: "x-password-2" });
    expect(again.status).toBe(400);

    expect(
      (await post("/sign-in/email", freshIp(), { email, password: "old-password-1" })).status,
    ).toBe(401);
    expect(
      (await post("/sign-in/email", freshIp(), { email, password: "new-password-1" })).status,
    ).toBe(200);
  });
});

describe("Better Auth session cookie", () => {
  it("HttpOnly و SameSite=Lax، وبدون Secure على http", async () => {
    const email = `cookie-${randomUUID()}@test.local`;
    const password = `pw-${randomUUID()}`;
    const signUp = await post("/sign-up/email", freshIp(), {
      email,
      password,
      name: "Cookie Test",
    });
    expect(signUp.status).toBe(200);
    const [user] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
    userIds.push(user.id);

    const res = await post("/sign-in/email", freshIp(), { email, password });
    expect(res.status).toBe(200);

    const cookie = res.headers.getSetCookie().find((c) => c.includes("session_token="));
    expect(cookie).toBeDefined();
    expect(cookie).toMatch(/;\s*HttpOnly/i);
    expect(cookie).toMatch(/;\s*SameSite=Lax/i);
    // useSecureCookies مربوط بـ BETTER_AUTH_URL — هون http://localhost
    expect(serverEnv.BETTER_AUTH_URL.startsWith("https://")).toBe(false);
    expect(cookie).not.toMatch(/;\s*Secure/i);
  });
});
