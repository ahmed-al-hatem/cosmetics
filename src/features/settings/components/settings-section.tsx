import type { ReactNode } from "react";
import type { Control, UseFormRegister, UseFormSetValue } from "react-hook-form";
import type { SettingsFormInput, SettingsInput } from "@/features/settings/schemas";
import { cn } from "@/utils/cn";

type Form = SettingsFormInput;

export const SELECT =
  "h-12 w-full min-w-0 cursor-pointer rounded-lg border border-input bg-background px-2 text-base text-foreground transition-colors focus-visible:border-ring disabled:cursor-not-allowed disabled:bg-disabled-field aria-invalid:border-destructive";

/** بطاقة قسم بصفحة الإعدادات: عنوان، ملاحظة، وعنصر جانبي اختياري (شارة، مفتاح، زر) */
export function Section({
  title,
  hint,
  aside,
  className,
  children,
}: {
  className?: string;
  title: string;
  hint?: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      className={cn(
        "flex min-w-0 flex-col gap-3.5 rounded-xl border border-border bg-card p-4 md:p-5",
        className,
      )}
    >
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

export type SectionProps = {
  control: Control<Form, unknown, SettingsInput>;
  register: UseFormRegister<Form>;
  setValue: UseFormSetValue<Form>;
  err: (path: string) => string | undefined;
};

export function Switch({
  checked,
  label,
  onChange,
}: {
  checked: boolean;
  label: string;
  onChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className="flex h-11 w-12 shrink-0 cursor-pointer items-center"
    >
      <span
        className={cn(
          "flex h-6 w-11 items-center rounded-full p-0.5 transition-colors duration-200",
          checked ? "justify-end bg-primary" : "justify-start bg-input",
        )}
      >
        <span className="size-5 rounded-full bg-background" />
      </span>
    </button>
  );
}

export const dirtyOpts = { shouldDirty: true, shouldValidate: false } as const;
