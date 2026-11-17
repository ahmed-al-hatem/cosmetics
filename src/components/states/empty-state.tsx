import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/utils/cn";

/**
 * ما في شي نعرضه بعد (سلة فاضية، بحث بدون نتائج) — DESIGN.md §7.
 * قرص رمادي فيه أيقونة، عنوان، سطر واحد، و**طريق واحد** للأمام (`action`).
 * `as`: h1 لما الحالة هي الصفحة كلها (السلة الفاضية)، h2 لما هي جزء من صفحة (نتائج القائمة).
 */
export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  as: Heading = "h2",
  className,
}: {
  icon: LucideIcon;
  title: string;
  description?: string;
  action?: ReactNode;
  as?: "h1" | "h2";
  className?: string;
}) {
  return (
    <div
      className={cn("flex flex-col items-center gap-3 px-6 py-10 text-center md:py-16", className)}
    >
      <span className="flex size-24 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <Icon className="size-10" strokeWidth={1.5} aria-hidden="true" />
      </span>
      <Heading
        className={cn("leading-snug font-bold", Heading === "h1" ? "text-title" : "text-xl")}
      >
        {title}
      </Heading>
      {description && (
        <p className="max-w-sm leading-relaxed text-muted-foreground">{description}</p>
      )}
      {action && <div className="mt-1">{action}</div>}
    </div>
  );
}
