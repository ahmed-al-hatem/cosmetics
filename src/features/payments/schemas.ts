import "@/i18n/zod";
import { z } from "zod";

/** رفع إشعار الحوالة من صفحة الطلب (FormData). النوع والحجم بيتحققوا من البايتات بالسيرفر */
export const uploadReceiptSchema = z.object({
  trackingToken: z.string().trim().min(1).max(100),
  turnstileToken: z.string().min(1),
  file: z.instanceof(File),
});

export type UploadReceiptInput = z.infer<typeof uploadReceiptSchema>;

/** مراجعة الإشعار من اللوحة — الرفض سببه إلزامي */
export const reviewReceiptSchema = z.discriminatedUnion("decision", [
  z.object({ receiptId: z.number().int().positive(), decision: z.literal("approve") }),
  z.object({
    receiptId: z.number().int().positive(),
    decision: z.literal("reject"),
    reason: z.string().trim().min(1).max(500),
  }),
]);

export type ReviewReceiptInput = z.infer<typeof reviewReceiptSchema>;
