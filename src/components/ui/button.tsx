import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";
import { cn } from "@/utils/cn";

/**
 * الأزرار — DESIGN.md §6. `buy` (برتقالي) لإجراء الشراء الوحيد بكل منطقة.
 * حالة الإرسال: الزر بيضل بمكانه، `disabled` + spinner + نص "جارٍ…".
 */
const buttonVariants = cva(
  "inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-lg font-bold whitespace-nowrap transition-[color,background-color,border-color,transform] duration-150 select-none enabled:active:scale-[.96] disabled:cursor-not-allowed aria-invalid:border-destructive [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-5",
  {
    variants: {
      variant: {
        buy: "bg-buy text-buy-foreground hover:bg-buy-hover",
        default: "bg-primary text-primary-foreground hover:bg-primary-hover",
        outline:
          "border border-primary bg-background text-primary hover:bg-accent [a&]:hover:bg-accent",
        neutral: "border border-input bg-background text-foreground-soft hover:bg-muted",
        destructive: "bg-destructive text-white hover:bg-error-foreground",
        ghost: "hover:bg-accent hover:text-accent-foreground",
        link: "h-auto px-0 font-normal text-link underline underline-offset-4 hover:text-link-hover",
      },
      size: {
        lg: "h-12 px-6 text-base",
        default: "h-11 px-4 text-sm",
        sm: "h-9 px-3 text-sm",
        icon: "size-11 rounded-full",
      },
    },
    compoundVariants: [
      // معطّل (مش متوفر): ألوان التعطيل مش شفافية. أثناء الإرسال (aria-busy) بيحتفظ بلونه
      {
        variant: ["buy", "default", "destructive"],
        className:
          "not-aria-busy:disabled:bg-disabled not-aria-busy:disabled:text-disabled-foreground",
      },
    ],
    defaultVariants: {
      variant: "default",
      size: "lg",
    },
  },
);

function Button({
  className,
  variant = "default",
  size = "lg",
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
  }) {
  const Comp = asChild ? Slot.Root : "button";

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  );
}

export { Button, buttonVariants };
