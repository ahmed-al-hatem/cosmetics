import "@/i18n/zod";
import { z } from "zod";
import { phoneSchema } from "@/features/checkout/schemas";
import { isTrackingToken, parseOrderNumber } from "./track";

/** `/track`: رقم الطلب (`#10482` / `SK-10482` / `10482`) + الهاتف اللي انطلب فيه (← E.164) */
export const trackOrderSchema = z.object({
  orderNumber: z
    .string()
    .trim()
    .transform((value, ctx) => {
      const n = parseOrderNumber(value);
      if (n === null) {
        ctx.addIssue({ code: "custom", message: "invalid_order_number" });
        return z.NEVER;
      }
      return n;
    }),
  phone: phoneSchema,
});
export type TrackOrderFormInput = z.input<typeof trackOrderSchema>;
export type TrackOrderInput = z.output<typeof trackOrderSchema>;

/** بطاقة «آخر طلب من هذا الجهاز»: التوكن من localStorage */
export const trackingTokenSchema = z.string().refine(isTrackingToken);
