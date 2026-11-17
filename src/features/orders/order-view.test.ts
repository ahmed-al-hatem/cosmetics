import { describe, expect, it } from "vitest";
import { buildTimeline, isExpiredCancellation, timeLeft, type TimelineInput } from "./order-view";

const t0 = new Date("2026-11-17T10:00:00Z");
const at = (h: number) => new Date(t0.getTime() + h * 3_600_000);

const base: TimelineInput = {
  status: "awaiting_payment",
  paymentMethod: "bank_transfer",
  paymentStatus: "pending",
  createdAt: t0,
  shippedAt: null,
  deliveredAt: null,
  history: [{ toStatus: "awaiting_payment", at: t0 }],
  latestReceiptAt: null,
};

const shape = (input: TimelineInput) => buildTimeline(input).map((s) => `${s.key}:${s.state}`);

describe("buildTimeline", () => {
  it("حوالة بانتظار الإشعار", () => {
    expect(shape(base)).toEqual([
      "placed:done",
      "awaitingReceipt:now",
      "paymentReview:todo",
      "prepareAndShip:todo",
    ]);
  });

  it("حوالة والإشعار مرفوع ← المراجعة هي الحالية، ووقت الرفع ظاهر", () => {
    const steps = buildTimeline({ ...base, paymentStatus: "submitted", latestReceiptAt: at(1) });
    expect(steps.map((s) => `${s.key}:${s.state}`)).toEqual([
      "placed:done",
      "receiptUploaded:done",
      "paymentReview:now",
      "prepareAndShip:todo",
    ]);
    expect(steps[1].at).toEqual(at(1));
  });

  it("إشعار مرفوض ← رجعنا لانتظار الإشعار", () => {
    expect(shape({ ...base, paymentStatus: "rejected" })[1]).toBe("awaitingReceipt:now");
  });

  it("واتساب بانتظار التأكيد", () => {
    expect(shape({ ...base, paymentMethod: "whatsapp" })).toEqual([
      "placed:done",
      "awaitingWhatsapp:now",
      "prepareAndShip:todo",
    ]);
  });

  it("الدفع عند الاستلام ما إله خطوة دفع", () => {
    expect(shape({ ...base, paymentMethod: "cod", status: "new" })).toEqual([
      "placed:done",
      "preparing:now",
      "shipped:todo",
      "delivered:todo",
    ]);
  });

  it("تم الشحن ← تواريخ كل خطوة من السجل", () => {
    const steps = buildTimeline({
      ...base,
      status: "shipped",
      paymentStatus: "verified",
      shippedAt: at(30),
      history: [
        { toStatus: "awaiting_payment", at: t0 },
        { toStatus: "new", at: at(5) },
        { toStatus: "processing", at: at(8) },
        { toStatus: "shipped", at: at(30) },
      ],
    });
    expect(steps.map((s) => `${s.key}:${s.state}`)).toEqual([
      "placed:done",
      "paymentConfirmed:done",
      "prepared:done",
      "shipped:now",
      "delivered:todo",
    ]);
    expect(steps.map((s) => s.at)).toEqual([t0, at(5), at(8), at(30), null]);
  });

  it("تم التوصيل", () => {
    expect(shape({ ...base, status: "delivered", deliveredAt: at(50) }).slice(-2)).toEqual([
      "shipped:done",
      "delivered:now",
    ]);
  });

  it("الملغى والمرتجع بدون شريط", () => {
    expect(buildTimeline({ ...base, status: "cancelled" })).toEqual([]);
    expect(buildTimeline({ ...base, status: "returned" })).toEqual([]);
  });
});

describe("timeLeft", () => {
  it("ساعات ودقائق لتحت", () => {
    expect(timeLeft(at(21 + 40 / 60 + 0.5 / 60), t0)).toEqual({ hours: 21, minutes: 40 });
  });
  it("خلصت المهلة ← null", () => {
    expect(timeLeft(t0, t0)).toBeNull();
    expect(timeLeft(at(-1), t0)).toBeNull();
  });
});

describe("isExpiredCancellation", () => {
  it("إلغاء من النظام = انتهت المهلة", () => {
    expect(
      isExpiredCancellation("cancelled", [
        { toStatus: "awaiting_payment", source: "customer" },
        { toStatus: "cancelled", source: "system" },
      ]),
    ).toBe(true);
  });
  it("إلغاء من الأدمن مش انتهاء مهلة", () => {
    expect(isExpiredCancellation("cancelled", [{ toStatus: "cancelled", source: "admin" }])).toBe(
      false,
    );
    expect(isExpiredCancellation("new", [{ toStatus: "cancelled", source: "system" }])).toBe(false);
  });
});
