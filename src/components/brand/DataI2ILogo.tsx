import React from "react";
import { cn } from "@/lib/utils";

interface DataI2ILogoProps {
  collapsed?: boolean;
  className?: string;
}

export function DataI2ILogo({ collapsed = false, className }: DataI2ILogoProps) {
  return (
    <div className={cn("flex items-center gap-2.5 select-none", className)}>
      <svg
        width="32"
        height="32"
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="shrink-0"
        aria-label="DATAI2I logo"
      >
        <rect width="36" height="36" rx="10" fill="#3E346F" />
        <path
          d="M10 11H18.5C22.6421 11 26 14.3579 26 18.5C26 22.6421 22.6421 26 18.5 26H10V11Z"
          stroke="#EADFFF"
          strokeWidth="2.4"
          strokeLinejoin="round"
        />
        <circle cx="15" cy="18.5" r="2.6" fill="#D5FA73" />
        <path
          d="M17.6 18.5H21.5"
          stroke="#D5FA73"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
      </svg>
      {!collapsed && (
        <div className="flex flex-col leading-none">
          <span className="font-display text-base font-bold tracking-tight text-foreground">
            DATA<span className="text-primary dark:text-[#EADFFF]">I2I</span>
          </span>
          <span className="text-[10px] font-medium uppercase tracking-[0.18em] text-muted-foreground">
            Agency OS
          </span>
        </div>
      )}
    </div>
  );
}

