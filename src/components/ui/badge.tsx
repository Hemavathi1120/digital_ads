import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium tracking-tight transition-colors backdrop-blur-md",
  {
    variants: {
      variant: {
        neutral:
          "bg-muted/90 text-muted-foreground border border-border/80 dark:bg-[#211B33]/85",
        indigo:
          "bg-[#EADFFF]/90 text-[#3E346F] dark:bg-[#3E346F]/65 dark:text-[#EADFFF] border border-[#592CE5]/25 dark:border-[#EADFFF]/20",
        lime:
          "bg-[#D5FA73] text-[#15121F] font-semibold border border-[#b4df47] shadow-2xs",
        amber:
          "bg-amber-100/95 text-amber-900 dark:bg-amber-950/75 dark:text-amber-200 border border-amber-300/70 dark:border-amber-700/50",
        danger:
          "bg-rose-100/95 text-rose-800 dark:bg-rose-950/75 dark:text-rose-200 border border-rose-300/70 dark:border-rose-700/50",
      },
    },
    defaultVariants: {
      variant: "neutral",
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant, className }))} {...props} />;
}

