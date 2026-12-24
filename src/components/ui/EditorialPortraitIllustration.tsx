"use client";

import React from "react";
import { cn, getInitials } from "@/lib/utils";
import { inferMemberGender, MemberGender } from "@/lib/gender-infer";

interface EditorialPortraitIllustrationProps {
  name: string;
  email?: string | null;
  roleLabel?: string;
  compact?: boolean;
  className?: string;
}

function FemaleEditorialSilhouette({ idPrefix }: { idPrefix: string }) {
  return (
    <svg
      viewBox="0 0 240 280"
      className="h-full w-full select-none"
      aria-hidden
    >
      <defs>
        <linearGradient id={`${idPrefix}-f-coat`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#F5D3C2" />
          <stop offset="100%" stopColor="#E6B6A0" />
        </linearGradient>
        <linearGradient id={`${idPrefix}-f-hair`} x1="0" y1="0" x2="0.2" y2="1">
          <stop offset="0%" stopColor="#5C4438" />
          <stop offset="100%" stopColor="#433027" />
        </linearGradient>
      </defs>

      {/* Flowing Back Hair Layer (left & shoulder drape matching reference) */}
      <path
        d="M 120 28
           C 72 28, 52 64, 52 106
           C 52 146, 48 186, 38 224
           C 32 246, 38 274, 52 280
           L 174 280
           C 178 252, 184 218, 184 182
           C 184 148, 188 122, 185 96
           C 181 56, 158 28, 120 28 Z"
        fill={`url(#${idPrefix}-f-hair)`}
      />

      {/* Blazer Shoulders & Inner Top */}
      <path
        d="M 12 280
           C 14 240, 22 216, 44 206
           C 62 198, 82 192, 92 190
           L 148 190
           C 158 192, 178 198, 196 206
           C 218 216, 226 240, 228 280 Z"
        fill={`url(#${idPrefix}-f-coat)`}
      />

      {/* Open Neckline Cutout & Inner Camisole */}
      <path
        d="M 88 190
           L 100 280
           L 142 280
           L 154 190 Z"
        fill="#FCECE4"
      />
      <path
        d="M 101 258
           L 141 258
           L 142 280
           L 100 280 Z"
        fill="#6D5344"
      />

      {/* Blazer Lapel Folds */}
      <path
        d="M 88 190 L 96 202 L 101 280 L 95 280 L 82 204 Z"
        fill="#DFAA91"
        opacity="0.72"
      />
      <path
        d="M 154 190 L 146 202 L 141 280 L 147 280 L 160 204 Z"
        fill="#DFAA91"
        opacity="0.72"
      />

      {/* Neck & Chin Shadow */}
      <path
        d="M 103 148 L 103 196 C 103 206, 137 206, 137 196 L 137 148 Z"
        fill="#FCECE4"
      />
      <path
        d="M 103 150 C 110 167, 130 167, 137 150 L 137 166 C 127 174, 113 174, 103 166 Z"
        fill="#EDD3C6"
      />

      {/* Ears & Pearl Stud Earrings */}
      <path
        d="M 79 108 C 72 108, 70 120, 74 128 C 76 133, 81 134, 83 130 Z"
        fill="#F8E1D6"
      />
      <path
        d="M 161 108 C 169 108, 171 120, 167 128 C 165 133, 160 134, 158 130 Z"
        fill="#F8E1D6"
      />
      <circle cx="77.5" cy="129.5" r="2.6" fill="#FFFFFF" />
      <circle cx="163.5" cy="129.5" r="2.6" fill="#FFFFFF" />

      {/* Faceless Oval Head Contour */}
      <path
        d="M 120 60
           C 92 60, 80 82, 81 110
           C 82 138, 99 161, 120 161
           C 141 161, 158 138, 159 110
           C 160 82, 148 60, 120 60 Z"
        fill="#FCECE4"
      />

      {/* Subtle Soft Hairline Inner Highlight */}
      <path
        d="M 118 55
           C 94 56, 80 74, 79 105
           L 86 108
           C 88 80, 100 66, 120 64
           C 138 64, 152 78, 156 106
           L 163 102
           C 159 72, 142 54, 118 55 Z"
        fill="#DFCCC4"
        opacity="0.7"
      />

      {/* Sculpted Front Hair Sweep + Left Long Strand Over Shoulder */}
      <path
        d="M 120 28
           C 72 28, 52 64, 52 106
           C 52 146, 48 186, 38 224
           C 32 248, 37 274, 51 280
           L 68 280
           C 82 260, 84 236, 76 212
           C 69 188, 76 164, 79 144
           C 80 124, 76 104, 82 86
           C 90 66, 106 58, 121 59
           C 134 60, 148 70, 158 92
           C 162 102, 165 114, 162 126
           C 169 124, 175 116, 179 102
           C 183 62, 158 28, 120 28 Z"
        fill={`url(#${idPrefix}-f-hair)`}
      />
    </svg>
  );
}

function MaleEditorialSilhouette({ idPrefix }: { idPrefix: string }) {
  return (
    <svg
      viewBox="0 0 240 280"
      className="h-full w-full select-none"
      aria-hidden
    >
      <defs>
        <linearGradient id={`${idPrefix}-m-coat`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#463E74" />
          <stop offset="100%" stopColor="#2C2552" />
        </linearGradient>
        <linearGradient id={`${idPrefix}-m-hair`} x1="0" y1="0" x2="0.4" y2="1">
          <stop offset="0%" stopColor="#3B2E2A" />
          <stop offset="100%" stopColor="#251D1B" />
        </linearGradient>
      </defs>

      {/* Tailored Jacket Shoulders */}
      <path
        d="M 8 280
           C 10 236, 20 212, 46 202
           C 66 194, 86 190, 96 188
           L 144 188
           C 154 190, 174 194, 194 202
           C 220 212, 230 236, 232 280 Z"
        fill={`url(#${idPrefix}-m-coat)`}
      />

      {/* Crisp Open-Collar Inner Shirt */}
      <path
        d="M 90 190
           L 120 278
           L 150 190 Z"
        fill="#FFFFFF"
      />
      <path
        d="M 96 188 L 116 218 L 103 230 L 84 196 Z"
        fill="#E5E1F2"
      />
      <path
        d="M 144 188 L 124 218 L 137 230 L 156 196 Z"
        fill="#E5E1F2"
      />

      {/* Structured Blazer Lapels */}
      <path
        d="M 78 196 L 96 188 L 112 246 L 96 280 L 82 280 Z"
        fill="#332B5E"
        opacity="0.85"
      />
      <path
        d="M 162 196 L 144 188 L 128 246 L 144 280 L 158 280 Z"
        fill="#332B5E"
        opacity="0.85"
      />

      {/* Neck & Chin Contour Shadow */}
      <path
        d="M 101 146 L 101 192 C 106 206, 134 206, 139 192 L 139 146 Z"
        fill="#FCEBE2"
      />
      <path
        d="M 101 150 C 109 169, 131 169, 139 150 L 139 166 C 129 175, 111 175, 101 166 Z"
        fill="#ECD0C3"
      />

      {/* Ears */}
      <path
        d="M 79 108 C 72 108, 70 120, 74 128 C 76 133, 81 134, 83 130 Z"
        fill="#F6DDD2"
      />
      <path
        d="M 161 108 C 169 108, 171 120, 167 128 C 165 133, 160 134, 158 130 Z"
        fill="#F6DDD2"
      />

      {/* Faceless Jawline & Head Contour */}
      <path
        d="M 120 56
           C 90 56, 79 79, 80 109
           C 81 134, 93 153, 110 160
           C 116 162, 124 162, 130 160
           C 147 153, 159 134, 160 109
           C 161 79, 150 56, 120 56 Z"
        fill="#FCEBE2"
      />

      {/* Soft Hairline Shadow */}
      <path
        d="M 82 86 C 92 70, 144 68, 158 88 L 159 80 C 145 60, 95 62, 81 80 Z"
        fill="#DFCBC2"
        opacity="0.7"
      />

      {/* Sculpted Short Tapered Side-Part Hair */}
      <path
        d="M 78 106
           C 74 82, 80 54, 102 42
           C 118 33, 144 35, 158 50
           C 168 62, 168 86, 162 106
           C 160 92, 157 82, 150 76
           C 138 66, 112 68, 96 78
           C 87 84, 83 92, 78 106 Z"
        fill={`url(#${idPrefix}-m-hair)`}
      />
      <path
        d="M 102 42 C 120 35, 144 39, 155 52 C 140 48, 116 50, 96 63 C 96 52, 98 46, 102 42 Z"
        fill="#53423D"
        opacity="0.45"
      />
    </svg>
  );
}

export function EditorialPortraitIllustration({
  name,
  email,
  roleLabel,
  compact = false,
  className,
}: EditorialPortraitIllustrationProps) {
  const reactId = React.useId().replace(/[^a-zA-Z0-9]/g, "");
  const gender: MemberGender = inferMemberGender(name, email);
  const initials = getInitials(name);

  if (compact) {
    return (
      <div
        className={cn(
          "relative flex h-full w-full items-end justify-center overflow-hidden bg-gradient-to-b from-[#F5F2FB] via-[#ECE7F7] to-[#DFD7F2] dark:from-[#2B2246] dark:via-[#211A37] dark:to-[#171229]",
          className
        )}
      >
        <div className="h-[94%] w-[94%] translate-y-[4%]">
          {gender === "male" ? (
            <MaleEditorialSilhouette idPrefix={reactId} />
          ) : (
            <FemaleEditorialSilhouette idPrefix={reactId} />
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      className={cn(
        "relative flex h-full w-full items-end justify-center overflow-hidden bg-gradient-to-b from-[#F8F6FC] via-[#F0ECF8] to-[#E4DCF4] dark:from-[#282041] dark:via-[#1F1834] dark:to-[#161127]",
        className
      )}
    >
      {/* Subtle Studio Ring & Atmospheric Accent — blends artwork into card design */}
      <div
        aria-hidden
        className="pointer-events-none absolute left-1/2 top-[44%] h-40 w-40 -translate-x-1/2 -translate-y-1/2 rounded-full border border-[#592CE5]/12 bg-white/40 blur-[0.5px] dark:border-[#EADFFF]/12 dark:bg-[#592CE5]/10"
      />

      {/* Editorial Faceless Bust Illustration */}
      <div className="relative z-10 h-[92%] w-[92%] translate-y-[3%] transition-transform duration-300 group-hover:scale-[1.04]">
        {gender === "male" ? (
          <MaleEditorialSilhouette idPrefix={reactId} />
        ) : (
          <FemaleEditorialSilhouette idPrefix={reactId} />
        )}
      </div>

      {/* Integrated Frosted Monogram Tag (keeps visual rich & role-linked, not just a plain image) */}
      <div className="pointer-events-none absolute bottom-2.5 left-2.5 z-10 inline-flex items-center gap-1.5 rounded-full border border-[#3E346F]/14 bg-white/85 px-2 py-0.5 shadow-2xs backdrop-blur-md transition-opacity duration-150 group-hover:opacity-0 dark:border-white/15 dark:bg-[#19142B]/85">
        <span className="font-mono text-[9.5px] font-bold tracking-wider text-[#3E346F] dark:text-[#EADFFF]">
          {initials}
        </span>
        {roleLabel && (
          <span className="hidden max-w-[82px] truncate text-[9px] font-medium text-slate-500 sm:inline dark:text-slate-300">
            · {roleLabel}
          </span>
        )}
      </div>
    </div>
  );
}
