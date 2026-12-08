// shadcn/ui-compatible button; source owned locally, upstream MIT (see THIRD_PARTY.md).
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "../../lib/utils.ts";

const variants = cva(
  "sky:inline-flex sky:items-center sky:justify-center sky:gap-2 sky:rounded-lg sky:text-sm sky:font-medium sky:transition-colors sky:cursor-pointer sky:focus-visible:outline-2 sky:focus-visible:outline-offset-2 sky:focus-visible:outline-primary sky:disabled:pointer-events-none sky:disabled:opacity-40 sky:[&_svg]:size-4 sky:shrink-0",
  {
    variants: {
      variant: {
        default: "sky:bg-primary sky:text-primary-foreground sky:hover:opacity-90",
        outline: "sky:border sky:border-border sky:bg-surface sky:hover:bg-muted",
        ghost: "sky:text-muted-foreground sky:hover:bg-muted sky:hover:text-foreground",
      },
      size: {
        default: "sky:h-9 sky:px-3",
        icon: "sky:size-9",
        sm: "sky:h-8 sky:px-2.5 sky:text-xs",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);
export function Button({
  className,
  variant,
  size,
  asChild = false,
  ...props
}: ComponentProps<"button"> & VariantProps<typeof variants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot : "button";
  return (
    <Comp
      data-slot="button"
      type="button"
      className={cn(variants({ variant, size, className }))}
      {...props}
    />
  );
}
