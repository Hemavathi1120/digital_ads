import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl text-sm font-medium transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 cursor-pointer",
  {
    variants: {
      variant: {
        default:
          "bg-gradient-to-b from-[#493D82] to-[#3E346F] text-white shadow-sm shadow-[#3E346F]/20 ring-1 ring-inset ring-white/15 hover:from-[#574996] hover:to-[#493D82] active:scale-[0.985]",
        lime:
          "bg-[#D5FA73] text-[#15121F] font-semibold shadow-sm shadow-[#D5FA73]/25 ring-1 ring-inset ring-black/5 hover:bg-[#c8f556] active:scale-[0.985]",
        secondary:
          "bg-muted text-foreground hover:bg-[#EADFFF]/70 dark:hover:bg-[#2d2547]",
        outline:
          "border border-border bg-surface/90 shadow-2xs backdrop-blur-md hover:bg-muted/80 hover:border-[#592CE5]/30 text-foreground active:scale-[0.985]",
        ghost: "hover:bg-muted text-foreground",
        destructive:
          "bg-rose-600 text-white shadow-sm hover:bg-rose-700 active:scale-[0.985]",
      },
      size: {
        default: "h-9 px-4 py-2",
        sm: "h-8 rounded-lg px-3 text-xs",
        lg: "h-10 rounded-xl px-5 text-sm",
        icon: "h-9 w-9",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, ...props }, ref) => (
    <button
      ref={ref}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
);
Button.displayName = "Button";

