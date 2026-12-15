import "server-only";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { serverEnv } from "@/config/env";

/**
 * تخزين الملفات على Cloudflare R2 (S3 API).
 * - public: صور المنتجات (R2_PUBLIC_BUCKET)
 * - private: إشعارات الحوالة (R2_PRIVATE_BUCKET) — بتنعرض بروابط موقّعة مؤقتة بس
 *
 * الكود بيتعامل مع ObjectStorage مش مع S3 مباشرة، فالاختبارات بتبدّله بـ setStorage().
 */

export type Bucket = "public" | "private";

export interface ObjectStorage {
  put(bucket: Bucket, key: string, body: Uint8Array, contentType: string): Promise<void>;
  delete(bucket: Bucket, key: string): Promise<void>;
  /** محتوى الملف، أو null إذا مش موجود */
  get(bucket: Bucket, key: string): Promise<Uint8Array | null>;
  /** كل المفاتيح تحت البادئة (ListObjectsV2، 1000 بالصفحة، بيلحق ContinuationToken) */
  list(bucket: Bucket, prefix: string): Promise<string[]>;
  /** رابط موقّع لقراءة ملف من الـ bucket الخاص */
  signedGetUrl(key: string, ttlSeconds: number): Promise<string>;
}

/** اللي منحتاجه من S3Client — الاختبارات بتمرّر client مزيّف */
type S3Send = Pick<S3Client, "send">;

/** ملف مش موجود: R2 بيرجّع NoSuchKey (أو 404 بدون اسم) */
function isNotFound(err: unknown): boolean {
  if (typeof err !== "object" || err === null) return false;
  const e = err as { name?: string; $metadata?: { httpStatusCode?: number } };
  return e.name === "NoSuchKey" || e.name === "NotFound" || e.$metadata?.httpStatusCode === 404;
}

/** محتوى ملف كـ bytes، أو null إذا مش موجود. أي خطأ تاني بينرمى */
export async function getObjectBytes(
  client: S3Send,
  bucket: string,
  key: string,
): Promise<Uint8Array | null> {
  try {
    const res = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
    if (!res.Body) return null;
    return await res.Body.transformToByteArray();
  } catch (err) {
    if (isNotFound(err)) return null;
    throw err;
  }
}

/** كل المفاتيح تحت البادئة، صفحة ورا صفحة لحد ما يخلص الـ ContinuationToken */
export async function listObjectKeys(
  client: S3Send,
  bucket: string,
  prefix: string,
): Promise<string[]> {
  const keys: string[] = [];
  let token: string | undefined;
  do {
    const res = await client.send(
      new ListObjectsV2Command({ Bucket: bucket, Prefix: prefix, ContinuationToken: token }),
    );
    for (const obj of res.Contents ?? []) if (obj.Key) keys.push(obj.Key);
    token = res.IsTruncated ? res.NextContinuationToken : undefined;
  } while (token);
  return keys;
}

function createR2Storage(): ObjectStorage {
  const client = new S3Client({
    region: "auto",
    // R2_ACCOUNT_ID = الـ ID لحاله (env.ts بيرفض الرابط)
    endpoint: `https://${serverEnv.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: serverEnv.R2_ACCESS_KEY_ID,
      secretAccessKey: serverEnv.R2_SECRET_ACCESS_KEY,
    },
  });
  const bucketName = (b: Bucket) =>
    b === "public" ? serverEnv.R2_PUBLIC_BUCKET : serverEnv.R2_PRIVATE_BUCKET;

  return {
    async put(bucket, key, body, contentType) {
      await client.send(
        new PutObjectCommand({
          Bucket: bucketName(bucket),
          Key: key,
          Body: body,
          ContentType: contentType,
        }),
      );
    },
    async delete(bucket, key) {
      await client.send(new DeleteObjectCommand({ Bucket: bucketName(bucket), Key: key }));
    },
    get(bucket, key) {
      return getObjectBytes(client, bucketName(bucket), key);
    },
    list(bucket, prefix) {
      return listObjectKeys(client, bucketName(bucket), prefix);
    },
    signedGetUrl(key, ttlSeconds) {
      return getSignedUrl(
        client,
        new GetObjectCommand({
          Bucket: bucketName("private"),
          Key: key,
          ResponseContentDisposition: "inline",
        }),
        { expiresIn: ttlSeconds },
      );
    },
  };
}

/** رابط عام لملف بالـ bucket العام (صور المنتجات) */
export function publicUrl(key: string): string {
  return `${serverEnv.R2_PUBLIC_URL}/${key}`;
}

let instance: ObjectStorage | null = null;

/** العميل بيتنشأ عند أول استخدام — الـ import ما بيحتاج متغيرات R2 (وما بيتحقق منها) */
export function getStorage(): ObjectStorage {
  instance ??= createR2Storage();
  return instance;
}

/** للاختبارات: تبديل التخزين بـ mock (null = رجوع لـ R2) */
export function setStorage(storage: ObjectStorage | null) {
  instance = storage;
}
