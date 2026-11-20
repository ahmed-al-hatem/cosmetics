import type { ReactNode } from "react";

/** إطار صفحات الدخول والتسجيل والاسترجاع: عمود ضيق، عنوان + تمهيد، الفورم، وروابط تحت */
export function AuthShell({
  title,
  intro,
  footer,
  children,
}: {
  title: string;
  intro: string;
  footer?: ReactNode;
  children: ReactNode;
}) {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-col gap-6 px-4 py-8 md:py-12">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl leading-snug font-bold">{title}</h1>
        <p className="leading-relaxed text-muted-foreground">{intro}</p>
      </div>
      {children}
      {footer && (
        <div className="flex flex-col items-center gap-1 border-t border-border pt-4 text-sm">
          {footer}
        </div>
      )}
    </main>
  );
}

/** «سؤال؟ <رابط>» بسطر واحد تحت الفورم */
export function AuthFooterLine({ children }: { children: ReactNode }) {
  return <p className="flex flex-wrap items-center justify-center gap-x-1">{children}</p>;
}
