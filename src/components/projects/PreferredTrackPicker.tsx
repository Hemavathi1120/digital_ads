"use client";

import React from "react";
import { CheckCircle2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { DepartmentKey, PREFERRED_TRACK_OPTIONS, getPreferredTrackLabel } from "@/types/domain";

interface PreferredTrackBadgesProps {
  departmentKeys: DepartmentKey[];
}

export function PreferredTrackBadges({ departmentKeys }: PreferredTrackBadgesProps) {
  const labels = Array.from(new Set(departmentKeys.map((dk) => getPreferredTrackLabel(dk))));
  if (labels.length === 0) return null;

  return (
    <div className="flex max-w-full flex-wrap items-center justify-center gap-1 px-2">
      {labels.map((track) => (
        <span
          key={track}
          className="rounded-full border border-[#592CE5]/30 bg-surface/80 px-2 py-0.5 text-[10px] font-semibold tracking-tight text-[#3E346F] shadow-2xs backdrop-blur-md dark:border-[#EADFFF]/25 dark:bg-[#15121F]/80 dark:text-[#EADFFF]"
        >
          {track}
        </span>
      ))}
    </div>
  );
}

interface PreferredTrackPickerProps {
  selected: DepartmentKey[];
  onChange: (next: DepartmentKey[]) => void;
  label?: string;
}

/**
 * Shared multi-select pill picker for the Art Director's preferred project track
 * (Content Creator / Marketing / Developer), displayed directly on the project tile face.
 */
export function PreferredTrackPicker({
  selected,
  onChange,
  label = "Preferred Option",
}: PreferredTrackPickerProps) {
  function toggle(key: DepartmentKey) {
    onChange(
      selected.includes(key)
        ? selected.filter((item) => item !== key)
        : [...selected, key]
    );
  }

  return (
    <div>
      <label className="mb-1.5 block font-medium">
        {label}{" "}
        <span className="font-normal text-muted-foreground">
          (shown on project tile)
        </span>
      </label>
      <div className="flex flex-wrap gap-2">
        {PREFERRED_TRACK_OPTIONS.map((opt) => {
          const active = selected.includes(opt.key);
          return (
            <button
              key={opt.key}
              type="button"
              onClick={() => toggle(opt.key)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-medium transition-colors",
                active
                  ? "border-[#592CE5] bg-[#3E346F] text-white shadow-2xs"
                  : "border-border bg-surface/70 text-muted-foreground hover:text-foreground"
              )}
            >
              {active && <CheckCircle2 className="h-3 w-3 text-[#D5FA73]" />}
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
