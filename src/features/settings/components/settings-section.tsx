import type { ReactNode } from "react";

/** بطاقة قسم بصفحة الإعدادات: عنوان، ملاحظة، وعنصر جانبي اختياري (شارة، مفتاح، زر) */
export function Section({
  title,
  hint,
  aside,
  children,
}: {
  title: string;
  hint?: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="flex min-w-0 flex-col gap-3.5 rounded-xl border border-border bg-card p-4 md:p-5">
      <div className="flex items-start justify-between gap-2">
        <div className="flex flex-col gap-0.5">
          <h2 className="text-lg leading-snug font-bold">{title}</h2>
          {hint && <p className="text-[13px] leading-relaxed text-muted-foreground">{hint}</p>}
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}
