import type { Control, UseFormRegister, UseFormSetValue } from "react-hook-form";
import type { SettingsFormInput, SettingsInput } from "@/features/settings/schemas";

// القسم وزر التشغيل صاروا مشتركين (لوحة المساعد كمان)
export { Section, Switch } from "@/components/admin/admin-section";

type Form = SettingsFormInput;

export const SELECT =
  "h-12 w-full min-w-0 cursor-pointer rounded-lg border border-input bg-background px-2 text-base text-foreground transition-colors focus-visible:border-ring disabled:cursor-not-allowed disabled:bg-disabled-field aria-invalid:border-destructive";

export type SectionProps = {
  control: Control<Form, unknown, SettingsInput>;
  register: UseFormRegister<Form>;
  setValue: UseFormSetValue<Form>;
  err: (path: string) => string | undefined;
};

export const dirtyOpts = { shouldDirty: true, shouldValidate: false } as const;
