import "server-only";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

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
  /** رابط موقّع لقراءة ملف من الـ bucket الخاص */
  signedGetUrl(key: string, ttlSeconds: number): Promise<string>;
}

function env(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`${name} is not set`);
  return v;
}

/** R2_ACCOUNT_ID: الـ ID لحاله، أو رابط الـ S3 API كامل كما بيعرضه Cloudflare */
function r2Endpoint(): string {
  const account = env("R2_ACCOUNT_ID").trim().replace(/\/+$/, "");
  return account.startsWith("https://") ? account : `https://${account}.r2.cloudflarestorage.com`;
}

function createR2Storage(): ObjectStorage {
  const client = new S3Client({
    region: "auto",
    endpoint: r2Endpoint(),
    credentials: {
      accessKeyId: env("R2_ACCESS_KEY_ID"),
      secretAccessKey: env("R2_SECRET_ACCESS_KEY"),
    },
  });
  const bucketName = (b: Bucket) => env(b === "public" ? "R2_PUBLIC_BUCKET" : "R2_PRIVATE_BUCKET");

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
  return `${env("R2_PUBLIC_URL").replace(/\/+$/, "")}/${key}`;
}

let instance: ObjectStorage | null = null;

/** العميل بيتنشأ عند أول استخدام — الـ import ما بيحتاج متغيرات R2 */
export function getStorage(): ObjectStorage {
  instance ??= createR2Storage();
  return instance;
}

/** للاختبارات: تبديل التخزين بـ mock (null = رجوع لـ R2) */
export function setStorage(storage: ObjectStorage | null) {
  instance = storage;
}
