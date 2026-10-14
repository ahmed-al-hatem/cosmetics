import { randomInt, randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { eq, like, or } from "drizzle-orm";
import { serverEnv } from "@/config/env";
import { db } from "@/db";
import { rateLimits, users } from "@/db/schema";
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
