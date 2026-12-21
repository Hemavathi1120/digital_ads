import * as React from "react";
import { cn } from "@/lib/utils";

export const Select = React.forwardRef<
  HTMLSelectElement,
  React.SelectHTMLAttributes<HTMLSelectElement>
>(({ className, children, ...props }, ref) => (
  <select
    ref={ref}
    className={cn(
      "flex h-9 w-full rounded-xl border border-border/90 bg-surface/95 px-3 py-1.5 text-sm text-foreground shadow-2xs hover:border-[#592CE5]/30 focus-visible:border-[#592CE5]/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/25 disabled:cursor-not-allowed disabled:opacity-50 transition-all dark:bg-[#141020]/90",
      className
    )}
    {...props}
  >
    {children}
  </select>
));
Select.displayName = "Select";

