import * as React from "react";
import { cn } from "@/lib/utils";

export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className, ...props }, ref) => (
  <textarea
    ref={ref}
    className={cn(
      "flex min-h-[84px] w-full rounded-xl border border-border/90 bg-surface/95 px-3.5 py-2.5 text-sm text-foreground shadow-2xs placeholder:text-muted-foreground/65 hover:border-[#592CE5]/30 focus-visible:border-[#592CE5]/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/25 disabled:cursor-not-allowed disabled:opacity-50 transition-all dark:bg-[#141020]/90",
      className
    )}
    {...props}
  />
));
Textarea.displayName = "Textarea";

