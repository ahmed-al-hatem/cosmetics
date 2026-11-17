import { randomInt, randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { eq, like, or } from "drizzle-orm";
import { serverEnv } from "@/config/env";
import { db } from "@/db";
import { rateLimits, users } from "@/db/schema";
import { isActiveAdmin } from "@/features/auth/roles";
import { auth } from "@/lib/auth";
import { POST } from "./route";

/**
 * الدخول من المتصفح عبر الـ route نفسه (/api/auth/[...all]) — هون الـ rate limit بيشتغل.
 * IPs من 198.18.0.0/15 (مدى اختبار)، جديد لكل طلب تسجيل حتى ما تتداخل الـ runs.
 */
const usedIps: string[] = [];
const userIds: string[] = [];

function freshIp() {
  const ip = `198.${randomInt(18, 20)}.${randomInt(0, 256)}.${randomInt(1, 255)}`;
  usedIps.push(ip);
  return ip;
}

function post(path: string, ip: string, body: unknown) {
  return POST(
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

async function createUser(patch: Partial<typeof users.$inferInsert> = {}) {
  const email = `route-${randomUUID()}@test.local`;
  const password = `pw-${randomUUID()}`;
  const res = await post("/sign-up/email", freshIp(), { email, password, name: "Route Test" });
  expect(res.status).toBe(200);
  const [user] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
  userIds.push(user.id);
  if (Object.keys(patch).length) await db.update(users).set(patch).where(eq(users.id, user.id));
  return { email, password };
}

/** دخول ← الجلسة كما بيشوفها requireAdminPage (من الكوكي) */
async function signInSession(email: string, password: string) {
  const res = await post("/sign-in/email", freshIp(), { email, password });
  expect(res.status).toBe(200);
  const cookie = res.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
  return auth.api.getSession({ headers: new Headers({ cookie }) });
}

afterAll(async () => {
  if (usedIps.length) {
    await db.delete(rateLimits).where(or(...usedIps.map((ip) => like(rateLimits.key, `${ip}|%`))));
  }
  for (const id of userIds) await db.delete(users).where(eq(users.id, id));
});

describe("/api/auth/[...all]", () => {
  it("كلمة سر غلط 5 مرات بـ 10 دقايق ← السادسة 429", async () => {
    const ip = freshIp();
    const body = { email: `nobody-${randomUUID()}@test.local`, password: "wrong-password" };
    for (let i = 0; i < 5; i++) {
      expect((await post("/sign-in/email", ip, body)).status).toBe(401);
    }
    expect((await post("/sign-in/email", ip, body)).status).toBe(429);
  });

  it("الأدمن بيدخل وجلسته أدمن فعّال", async () => {
    const { email, password } = await createUser({ role: "admin" });
    const session = await signInSession(email, password);
    expect(isActiveAdmin(session?.user)).toBe(true);
  });

  it("حساب زبون بيدخل بس مش أدمن (← 404 على /admin)", async () => {
    const { email, password } = await createUser();
    const session = await signInSession(email, password);
    expect(session?.user.role).toBe("customer");
    expect(isActiveAdmin(session?.user)).toBe(false);
  });

  it("أدمن محظور ما بياخد جلسة", async () => {
    const { email, password } = await createUser({ role: "admin", banned: true });
    const res = await post("/sign-in/email", freshIp(), { email, password });
    expect(res.status).toBe(403);
    expect(res.headers.getSetCookie().some((c) => c.includes("session_token="))).toBe(false);
  });
});
