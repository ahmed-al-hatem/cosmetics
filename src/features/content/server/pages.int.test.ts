import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { and, eq, inArray, like } from "drizzle-orm";
import { db } from "@/db";
import { contentPages, users } from "@/db/schema";
import { cleanup, createTestUser } from "@/test/fixtures";

/**
 * صفحات المحتوى على Neon branch الـ test: الجلسة وهمية، الكتابة حقيقية. الصفحات القانونية من
 * الـ seed (`db:test:reset`) — بترجع متل ما كانت بالآخر.
 */
const session = vi.hoisted(() => ({ current: null as unknown }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/cache", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/cache")>()),
  updateTag: vi.fn(),
  revalidatePath: vi.fn(),
  // القراءات المكاشة بدون كاش برا Next
  unstable_cache: (fn: unknown) => fn,
}));
vi.mock("@/i18n/navigation", () => ({ getPathname: vi.fn(), redirect: vi.fn() }));
vi.mock("next-intl/server", () => ({ getLocale: vi.fn() }));
vi.mock("@/lib/auth", () => ({
  auth: { api: { getSession: async () => session.current } },
}));

const { updateTag, revalidatePath } = await import("next/cache");
const { savePageAction, setPageStatusAction, deletePageAction, discardPageDraftAction } =
  await import("./actions");
const { getPublishedPage, listPublishedPages } = await import("./pages");

const PREFIX = "اختبار-صفحة";
let admin: string;
let bannedAdmin: string;
let customer: string;
let legalBefore: (typeof contentPages.$inferSelect)[];

async function loginAs(userId: string | null) {
  if (!userId) {
    session.current = null;
    return;
  }
  const [user] = await db.select().from(users).where(eq(users.id, userId));
  session.current = { user, session: { id: "s", userId } };
}

const row = async (id: number) =>
  (await db.select().from(contentPages).where(eq(contentPages.id, id)))[0];
const legal = async (slug: string) =>
  (
    await db
      .select()
      .from(contentPages)
      .where(and(eq(contentPages.slug, slug), eq(contentPages.locale, "ar")))
  )[0]!;

beforeAll(async () => {
  [admin, bannedAdmin, customer] = await Promise.all([
    createTestUser(),
    createTestUser(),
    createTestUser("customer"),
  ]);
  await db.update(users).set({ banned: true }).where(eq(users.id, bannedAdmin));
  legalBefore = await db.select().from(contentPages).where(eq(contentPages.isLegal, true));
});

afterAll(async () => {
  await db.delete(contentPages).where(like(contentPages.slug, `${PREFIX}%`));
  for (const p of legalBefore) {
    const { id, ...rest } = p;
    await db.update(contentPages).set(rest).where(eq(contentPages.id, id));
  }
  await cleanup([], [admin, bannedAdmin, customer]);
});

beforeEach(async () => {
  vi.mocked(updateTag).mockClear();
  vi.mocked(revalidatePath).mockClear();
  await loginAs(admin);
});

describe("seed", () => {
  it("الصفحات القانونية الأربعة منشورة، والمسودة من docs/legal-drafts", async () => {
    const pages = await db
      .select()
      .from(contentPages)
      .where(
        and(
          eq(contentPages.isLegal, true),
          inArray(contentPages.slug, ["kvkk", "distance-sales", "returns", "privacy"]),
        ),
      );
    expect(pages).toHaveLength(4);
    for (const p of pages) {
      expect(p.status).toBe("published");
      expect(p.title).not.toBe("");
      expect(p.draftBody).toContain("[[");
      expect(p.draftBody).not.toContain("<!--");
    }
  });
});

describe("الصلاحيات", () => {
  it.each([
    ["بدون جلسة", null, "UNAUTHORIZED"],
    ["زبون", "customer", "FORBIDDEN"],
    ["أدمن محظور", "banned", "FORBIDDEN"],
  ] as const)("%s ← مرفوض وما بينكتب شي", async (_, who, code) => {
    await loginAs(who === null ? null : who === "customer" ? customer : bannedAdmin);
    const result = await savePageAction({
      title: "صفحة ممنوعة",
      slug: `${PREFIX}-ممنوعة`,
      body: "نص",
      intent: "publish",
    });
    expect(result).toMatchObject({ ok: false, code });
    const [found] = await db
      .select()
      .from(contentPages)
      .where(eq(contentPages.slug, `${PREFIX}-ممنوعة`));
    expect(found).toBeUndefined();
  });
});

describe("صفحة المالك", () => {
  it("مسودة ← ما بتظهر؛ نشر ← بتظهر وبالفوتر؛ إيقاف ← 404؛ حذف", async () => {
    const created = await savePageAction({
      title: "من نحن",
      slug: `${PREFIX} من نحن`,
      body: "## قصتنا\n\nنص",
      intent: "draft",
    });
    if (!created.ok) throw new Error(created.code);
    const id = created.data.id;
    const slug = `${PREFIX}-من-نحن`;
    expect(await row(id)).toMatchObject({ slug, status: "draft", updatedBy: admin });
    expect(await getPublishedPage(slug, "ar")).toBeNull();
    // مسودة ما بتجدّد المتجر
    expect(updateTag).not.toHaveBeenCalled();

    expect(
      await savePageAction({ id, title: "من نحن", slug, body: "نص منشور", intent: "publish" }),
    ).toMatchObject({ ok: true });
    expect(await getPublishedPage(slug, "ar")).toMatchObject({ title: "من نحن", body: "نص منشور" });
    expect((await listPublishedPages("ar")).map((p) => p.slug)).toContain(slug);
    expect(updateTag).toHaveBeenCalledWith("content-pages");
    // أول نشر بيغيّر الفوتر ← كل الصفحات
    expect(revalidatePath).toHaveBeenCalledWith("/", "layout");

    // مسودة على صفحة منشورة: الموقع ما بيتغيّر
    await savePageAction({ id, title: "من نحن", slug, body: "تعديل جديد", intent: "draft" });
    expect(await row(id)).toMatchObject({ body: "نص منشور", draftBody: "تعديل جديد" });
    expect((await getPublishedPage(slug, "ar"))?.body).toBe("نص منشور");
    await discardPageDraftAction({ id });
    expect(await row(id)).toMatchObject({ draftTitle: null, draftBody: null });

    // نشر نص بس (نفس العنوان والرابط) ← الصفحة لحالها
    vi.mocked(revalidatePath).mockClear();
    await savePageAction({ id, title: "من نحن", slug, body: "نص تاني", intent: "publish" });
    expect(revalidatePath).toHaveBeenCalledWith(`/ar/pages/${slug}`);
    expect(revalidatePath).not.toHaveBeenCalledWith("/", "layout");

    expect(await setPageStatusAction({ id, status: "disabled" })).toMatchObject({ ok: true });
    expect(await getPublishedPage(slug, "ar")).toBeNull();
    expect((await listPublishedPages("ar")).map((p) => p.slug)).not.toContain(slug);

    expect(await deletePageAction({ id })).toMatchObject({ ok: true });
    expect(await row(id)).toBeUndefined();
  });

  it("رابط مستخدم ← PAGE_SLUG_TAKEN؛ نشر بدون نص ← INVALID_INPUT", async () => {
    const a = await savePageAction({
      title: "أ",
      slug: `${PREFIX}-مكرر`,
      body: "",
      intent: "draft",
    });
    expect(a).toMatchObject({ ok: false, code: "INVALID_INPUT" }); // عنوان حرف واحد
    const b = await savePageAction({
      title: "صفحة",
      slug: `${PREFIX}-مكرر`,
      body: "",
      intent: "draft",
    });
    expect(b).toMatchObject({ ok: true });
    const c = await savePageAction({
      title: "تانية",
      slug: `${PREFIX}-مكرر`,
      body: "",
      intent: "draft",
    });
    expect(c).toMatchObject({ ok: false, code: "PAGE_SLUG_TAKEN" });
    const d = await savePageAction({ title: "تالتة", slug: "", body: "  ", intent: "publish" });
    expect(d).toMatchObject({
      ok: false,
      code: "INVALID_INPUT",
      fieldErrors: { body: expect.any(String) },
    });
  });
});

describe("صفحات النظام", () => {
  it("موافقة الـ checkout ما بتتوقف، وصفحة النظام ما بتنحذف ولا بيتغيّر رابطها", async () => {
    const kvkk = await legal("kvkk");
    expect(await setPageStatusAction({ id: kvkk.id, status: "disabled" })).toMatchObject({
      ok: false,
      code: "PAGE_CONSENT_REQUIRED",
    });
    const ds = await legal("distance-sales");
    expect(await setPageStatusAction({ id: ds.id, status: "disabled" })).toMatchObject({
      ok: false,
      code: "PAGE_CONSENT_REQUIRED",
    });
    expect(await deletePageAction({ id: kvkk.id })).toMatchObject({
      ok: false,
      code: "PAGE_SYSTEM",
    });

    await savePageAction({
      id: kvkk.id,
      title: kvkk.title,
      slug: "رابط-تاني",
      body: "نص KVKK النهائي",
      intent: "publish",
    });
    expect(await legal("kvkk")).toMatchObject({
      slug: "kvkk",
      body: "نص KVKK النهائي",
      draftBody: null,
      updatedBy: admin,
    });
    expect(revalidatePath).toHaveBeenCalledWith("/ar/kvkk");
    expect(await getPublishedPage("kvkk", "ar")).toMatchObject({ isLegal: true });
  });

  it("الخصوصية بتتوقف وبترجع (مش من صفحات الموافقة)", async () => {
    const privacy = await legal("privacy");
    expect(await setPageStatusAction({ id: privacy.id, status: "disabled" })).toMatchObject({
      ok: true,
    });
    expect(await getPublishedPage("privacy", "ar")).toBeNull();
    expect(await setPageStatusAction({ id: privacy.id, status: "published" })).toMatchObject({
      ok: true,
    });
    expect(await getPublishedPage("privacy", "ar")).not.toBeNull();
  });

  it("لغة بدون نسخة ← العربي", async () => {
    expect((await getPublishedPage("returns", "tr"))?.slug).toBe("returns");
  });
});
