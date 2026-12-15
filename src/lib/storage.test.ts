import { describe, expect, it } from "vitest";
import { GetObjectCommand, ListObjectsV2Command } from "@aws-sdk/client-s3";
import { getObjectBytes, listObjectKeys } from "./storage";

/** client مزيّف: بيرجّع الردود بالترتيب وبيسجّل الأوامر */
function fakeClient(responses: (object | Error)[]) {
  const sent: unknown[] = [];
  return {
    sent,
    async send(cmd: unknown) {
      sent.push(cmd);
      const next = responses.shift();
      if (next instanceof Error) throw next;
      return next;
    },
  };
}

describe("listObjectKeys", () => {
  it("بيلحق الصفحات لحد ما يخلص الـ ContinuationToken", async () => {
    const client = fakeClient([
      {
        Contents: [{ Key: "products/1/a.webp" }, { Key: "products/1/a-480.webp" }],
        IsTruncated: true,
        NextContinuationToken: "t1",
      },
      { Contents: [{ Key: "products/2/b.webp" }], IsTruncated: false },
    ]);
    const keys = await listObjectKeys(client as never, "bucket", "products/");
    expect(keys).toEqual(["products/1/a.webp", "products/1/a-480.webp", "products/2/b.webp"]);
    expect(client.sent).toHaveLength(2);
    const [first, second] = client.sent as ListObjectsV2Command[];
    expect(first.input).toMatchObject({
      Bucket: "bucket",
      Prefix: "products/",
      ContinuationToken: undefined,
    });
    expect(second.input).toMatchObject({ ContinuationToken: "t1" });
  });

  it("بادئة فاضية ← []", async () => {
    const client = fakeClient([{ IsTruncated: false }]);
    expect(await listObjectKeys(client as never, "bucket", "banners/")).toEqual([]);
  });
});

describe("getObjectBytes", () => {
  it("بيرجّع البايتات", async () => {
    const client = fakeClient([
      { Body: { transformToByteArray: async () => new Uint8Array([1, 2]) } },
    ]);
    expect(await getObjectBytes(client as never, "bucket", "k")).toEqual(new Uint8Array([1, 2]));
    expect((client.sent[0] as GetObjectCommand).input).toEqual({ Bucket: "bucket", Key: "k" });
  });

  it("NoSuchKey أو 404 ← null", async () => {
    const noKey = Object.assign(new Error("x"), { name: "NoSuchKey" });
    const notFound = Object.assign(new Error("x"), { $metadata: { httpStatusCode: 404 } });
    expect(await getObjectBytes(fakeClient([noKey]) as never, "b", "k")).toBeNull();
    expect(await getObjectBytes(fakeClient([notFound]) as never, "b", "k")).toBeNull();
  });

  it("أي خطأ تاني بينرمى", async () => {
    await expect(
      getObjectBytes(fakeClient([new Error("R2 down")]) as never, "b", "k"),
    ).rejects.toThrow("R2 down");
  });
});
