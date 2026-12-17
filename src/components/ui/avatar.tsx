import React from "react";
import { cn, getInitials } from "@/lib/utils";

interface AvatarProps {
  name: string;
  src?: string | null;
  size?: "sm" | "md" | "lg";
  className?: string;
}

export function Avatar({ name, src, size = "md", className }: AvatarProps) {
  const dims =
    size === "sm"
      ? "h-7 w-7 text-[10px]"
      : size === "lg"
      ? "h-10 w-10 text-sm"
      : "h-8 w-8 text-xs";

  if (src) {
    return (
      <img
        src={src}
        alt={name}
        className={cn("rounded-full object-cover border border-border shrink-0", dims, className)}
      />
    );
  }

  return (
    <div
      className={cn(
        "inline-flex items-center justify-center rounded-full bg-[#3E346F] text-[#EADFFF] font-semibold shrink-0 border border-[#554985]/30",
        dims,
        className
      )}
      title={name}
    >
      {getInitials(name)}
    </div>
  );
}

export function ProgressBar({
  value,
  className,
  lime = false,
}: {
  value: number;
  className?: string;
  lime?: boolean;
}) {
  const clamped = Math.min(100, Math.max(0, value));
  return (
    <div className={cn("h-2 w-full overflow-hidden rounded-full bg-muted", className)}>
      <div
        className={cn(
          "h-full rounded-full transition-all duration-300",
          lime || clamped === 100
            ? "bg-[#D5FA73]"
            : "bg-gradient-to-r from-[#3E346F] to-[#554985] dark:from-[#6d5fd4] dark:to-[#9b8ff5]"
        )}
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-lg bg-muted", className)} />;
}

