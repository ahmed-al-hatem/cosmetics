import type { Bucket, ObjectStorage } from "@/lib/storage";

/**
 * ObjectStorage بالذاكرة للاختبارات (`setStorage(new MemoryStorage())`).
 * `failPuts`: مفاتيح رفعها دايماً بيفشل. `puts` و`gets`: سجل بالترتيب.
 */
export class MemoryStorage implements ObjectStorage {
  objects = new Map<string, { body: Uint8Array; contentType: string }>();
  failPuts = new Set<string>();
  puts: string[] = [];
  gets: string[] = [];

  private id(bucket: Bucket, key: string) {
    return `${bucket}/${key}`;
  }

  /** ملف موجود من قبل (بدون ما ينسجل بـ puts) */
  seed(bucket: Bucket, key: string, body: Uint8Array, contentType = "image/webp") {
    this.objects.set(this.id(bucket, key), { body, contentType });
  }

  has(bucket: Bucket, key: string) {
    return this.objects.has(this.id(bucket, key));
  }

  async put(bucket: Bucket, key: string, body: Uint8Array, contentType: string) {
    if (this.failPuts.has(key)) throw new Error("R2 down");
    this.puts.push(key);
    this.objects.set(this.id(bucket, key), { body, contentType });
  }

  async delete(bucket: Bucket, key: string) {
    this.objects.delete(this.id(bucket, key));
  }

  async get(bucket: Bucket, key: string) {
    this.gets.push(key);
    return this.objects.get(this.id(bucket, key))?.body ?? null;
  }

  async list(bucket: Bucket, prefix: string) {
    const start = `${bucket}/`;
    return [...this.objects.keys()]
      .filter((id) => id.startsWith(start + prefix))
      .map((id) => id.slice(start.length))
      .sort();
  }

  async signedGetUrl(key: string) {
    return `https://signed.test/${key}`;
  }
}
