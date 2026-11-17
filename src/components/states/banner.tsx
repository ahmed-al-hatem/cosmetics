import type { ReactNode } from "react";
import {
  CheckIcon,
  CircleAlertIcon,
  InfoIcon,
  TriangleAlertIcon,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/utils/cn";

export type BannerTone = "info" | "warning" | "error" | "success";

const TONES: Record<BannerTone, { className: string; icon: LucideIcon }> = {
  info: { className: "bg-info text-info-foreground", icon: InfoIcon },
  warning: { className: "bg-warning text-warning-foreground", icon: TriangleAlertIcon },
  error: { className: "bg-error text-error-foreground", icon: CircleAlertIcon },
  // النص أسود والأيقونة خضرا (التصميم: "تم تأكيد الدفع")
  success: {
    className: "bg-success text-success-foreground [&>svg]:text-primary",
    icon: CheckIcon,
  },
};

/**
 * حالة مستمرة بالصفحة (مش نتيجة ضغطة — هيك بيكون toast) — DESIGN.md §7.
 * بيضل ظاهر طول ما الحالة قائمة. `role="alert"` للخطأ بس، والباقي `status`.
 * `icon` بيبدّل الأيقونة الافتراضية (مثلاً شاحنة للشحن، ساعة للحجز). `action`: زر/رابط بالطرف.
 */
export function Banner({
  tone,
  icon,
  action,
  className,
  children,
}: {
  tone: BannerTone;
  icon?: LucideIcon;
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  const Icon = icon ?? TONES[tone].icon;

  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cn(
        "flex items-start gap-2 rounded-lg px-3 py-2.5 text-sm leading-relaxed",
        TONES[tone].className,
        className,
      )}
    >
      <Icon className="mt-0.5 size-[18px] shrink-0" strokeWidth={1.8} aria-hidden="true" />
      <div className="min-w-0 flex-1">{children}</div>
      {action && <div className="-my-2.5 -me-2 shrink-0">{action}</div>}
    </div>
  );
}
