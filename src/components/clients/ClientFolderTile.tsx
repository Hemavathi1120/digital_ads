"use client";

import React from "react";
import { motion } from "framer-motion";
import { TileDeleteButton } from "@/components/projects/DeleteProjectDialog";
import { cn, getInitials, isImageMediaUrl } from "@/lib/utils";
import { Client } from "@/types/domain";

interface ClientFolderTileProps {
  client: Client;
  projectCount: number;
  completedCount: number;
  hasRevision?: boolean;
  index: number;
  onSelect: () => void;
  onDelete: () => void;
}

interface FolderTheme {
  glow: string;
  backFill: string;
  backTabFill: string;
  frontBg: string;
  stickerPos: string;
  stickerRotate: string;
  pillTint: string;
}

const FOLDER_THEMES: FolderTheme[] = [
  {
    glow: "from-[#F48FB1]/45 via-[#C084FC]/40 to-[#592CE5]/35",
    backFill: "from-[#EC4899]/80 via-[#A855F7]/75 to-[#6D28D9]/85",
    backTabFill: "bg-[#EC4899]/85 dark:bg-[#F472B6]/80",
    frontBg:
      "from-[#F7E8F6]/82 via-[#E9DFF7]/78 to-[#D8CCF2]/86 dark:from-[#EEDAF0]/38 dark:via-[#C7B4DB]/34 dark:to-[#A692C4]/40",
    stickerPos: "left-5 top-5",
    stickerRotate: "-rotate-6",
    pillTint: "text-[#4C1D95] dark:text-[#EADFFF]",
  },
  {
    glow: "from-[#FB923C]/45 via-[#F472B6]/35 to-[#F59E0B]/35",
    backFill: "from-[#F97316]/85 via-[#EA580C]/80 to-[#C2410C]/85",
    backTabFill: "bg-[#F97316]/85 dark:bg-[#FB923C]/80",
    frontBg:
      "from-[#FCECE3]/84 via-[#F5DDD2]/78 to-[#E8C8B9]/86 dark:from-[#F2D5C9]/40 dark:via-[#D5B5A7]/34 dark:to-[#B59285]/40",
    stickerPos: "right-5 bottom-4",
    stickerRotate: "rotate-6",
    pillTint: "text-[#9A3412] dark:text-[#FED7AA]",
  },
  {
    glow: "from-[#4ADE80]/40 via-[#22C55E]/35 to-[#0D9488]/35",
    backFill: "from-[#16A34A]/80 via-[#15803D]/80 to-[#0F766E]/85",
    backTabFill: "bg-[#22C55E]/85 dark:bg-[#4ADE80]/80",
    frontBg:
      "from-[#E6F4EB]/84 via-[#D7EAE0]/78 to-[#C2DDD0]/86 dark:from-[#CFE6D8]/38 dark:via-[#B2CEBE]/34 dark:to-[#8FAF9F]/40",
    stickerPos: "left-5 top-6",
    stickerRotate: "-rotate-8",
    pillTint: "text-[#14532D] dark:text-[#BBF7D0]",
  },
  {
    glow: "from-[#60A5FA]/45 via-[#38BDF8]/35 to-[#6366F1]/35",
    backFill: "from-[#2563EB]/80 via-[#0284C7]/80 to-[#1D4ED8]/85",
    backTabFill: "bg-[#3B82F6]/85 dark:bg-[#60A5FA]/80",
    frontBg:
      "from-[#E7F1FC]/84 via-[#D7E6F7]/78 to-[#C2D6F0]/86 dark:from-[#D1E3F6]/38 dark:via-[#AEC7E3]/34 dark:to-[#8CA9CA]/40",
    stickerPos: "left-5 bottom-4",
    stickerRotate: "-rotate-6",
    pillTint: "text-[#1E3A8A] dark:text-[#BFDBFE]",
  },
  {
    glow: "from-[#A78BFA]/45 via-[#8B5CF6]/40 to-[#592CE5]/35",
    backFill: "from-[#7C3AED]/85 via-[#592CE5]/80 to-[#4338CA]/85",
    backTabFill: "bg-[#8B5CF6]/85 dark:bg-[#A78BFA]/80",
    frontBg:
      "from-[#EDE8FA]/84 via-[#E0D8F6]/78 to-[#CFC3EE]/86 dark:from-[#DFD4F6]/38 dark:via-[#BFB2DF]/34 dark:to-[#9B8CC2]/40",
    stickerPos: "right-6 bottom-4",
    stickerRotate: "rotate-6",
    pillTint: "text-[#3E346F] dark:text-[#EADFFF]",
  },
];

function FolderSticker({ variant }: { variant: number }) {
  const kind = variant % 5;
  return (
    <svg
      viewBox="0 0 48 48"
      className="h-9 w-9 drop-shadow-[0_3px_6px_rgba(20,16,38,0.28)]"
      aria-hidden
    >
      {/* Crisp white die-cut sticker backing + dark editorial line art */}
      {kind === 0 && (
        <g>
          <path
            d="M24 6 L28.4 16.4 L39.6 17.4 L31.1 24.8 L33.7 35.8 L24 30 L14.3 35.8 L16.9 24.8 L8.4 17.4 L19.6 16.4 Z"
            fill="#FFFFFF"
            stroke="#FFFFFF"
            strokeWidth="7"
            strokeLinejoin="round"
          />
          <path
            d="M24 8 L28 17.2 L38 18.1 L30.4 24.7 L32.7 34.4 L24 29.2 L15.3 34.4 L17.6 24.7 L10 18.1 L20 17.2 Z"
            fill="#FFFFFF"
            stroke="#1E1930"
            strokeWidth="2.4"
            strokeLinejoin="round"
          />
          <circle cx="24" cy="22" r="2.2" fill="#1E1930" />
        </g>
      )}
      {kind === 1 && (
        <g>
          <rect
            x="9"
            y="14"
            width="30"
            height="22"
            rx="5"
            fill="#FFFFFF"
            stroke="#FFFFFF"
            strokeWidth="7"
            strokeLinejoin="round"
          />
          <rect x="17" y="10" width="14" height="5" rx="2" fill="#FFFFFF" stroke="#FFFFFF" strokeWidth="6" />
          <rect
            x="10"
            y="14.5"
            width="28"
            height="21"
            rx="4.5"
            fill="#FFFFFF"
            stroke="#1E1930"
            strokeWidth="2.4"
          />
          <path
            d="M17.5 14.5 L19.5 10.5 L28.5 10.5 L30.5 14.5"
            fill="#FFFFFF"
            stroke="#1E1930"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <circle cx="24" cy="25" r="5.5" fill="none" stroke="#1E1930" strokeWidth="2.3" />
          <circle cx="32" cy="19" r="1.4" fill="#1E1930" />
        </g>
      )}
      {kind === 2 && (
        <g>
          <path
            d="M24 8 C32 8, 39 14.5, 39 22 C39 27, 35 30, 31 30 C29 30, 27.5 31.5, 28 33.5 C28.5 35.5, 27 38, 23 38 C14 38, 9 31.5, 9 23.5 C9 14.5, 15.5 8, 24 8 Z"
            fill="#FFFFFF"
            stroke="#FFFFFF"
            strokeWidth="7"
            strokeLinejoin="round"
          />
          <path
            d="M24 9.5 C31.5 9.5, 37.5 15, 37.5 22 C37.5 26.2, 34.4 28.8, 30.8 28.8 C28.3 28.8, 26.8 30.7, 27.4 33.2 C27.8 34.9, 26.5 36.8, 23 36.8 C15 36.8, 10.5 31, 10.5 23.5 C10.5 15.3, 16.5 9.5, 24 9.5 Z"
            fill="#FFFFFF"
            stroke="#1E1930"
            strokeWidth="2.3"
          />
          <circle cx="17.5" cy="20" r="2" fill="#1E1930" />
          <circle cx="23.5" cy="16.5" r="2" fill="#1E1930" />
          <circle cx="30" cy="20" r="2" fill="#1E1930" />
          <circle cx="18" cy="27.5" r="2" fill="#1E1930" />
        </g>
      )}
      {kind === 3 && (
        <g>
          <path
            d="M12 19 L24 9 L36 19 L31 36 L17 36 Z"
            fill="#FFFFFF"
            stroke="#FFFFFF"
            strokeWidth="7"
            strokeLinejoin="round"
          />
          <path
            d="M12 19 L18 11 L30 11 L36 19 L24 36 Z"
            fill="#FFFFFF"
            stroke="#1E1930"
            strokeWidth="2.3"
            strokeLinejoin="round"
          />
          <path d="M12 19 L36 19 M18 11 L24 36 L30 11" fill="none" stroke="#1E1930" strokeWidth="1.9" strokeLinejoin="round" />
        </g>
      )}
      {kind === 4 && (
        <g>
          <circle cx="24" cy="24" r="14.5" fill="#FFFFFF" stroke="#FFFFFF" strokeWidth="7" />
          <circle cx="24" cy="24" r="13.5" fill="#FFFFFF" stroke="#1E1930" strokeWidth="2.3" />
          <ellipse cx="24" cy="24" rx="6.2" ry="13.5" fill="none" stroke="#1E1930" strokeWidth="2" />
          <path d="M11 24 L37 24 M13.5 17.5 L34.5 17.5 M13.5 30.5 L34.5 30.5" stroke="#1E1930" strokeWidth="1.8" />
        </g>
      )}
    </svg>
  );
}

export function ClientFolderTile({
  client,
  projectCount,
  completedCount,
  hasRevision = false,
  index,
  onSelect,
  onDelete,
}: ClientFolderTileProps) {
  const isDraft = client.publicationStatus === "draft";
  const theme = FOLDER_THEMES[index % FOLDER_THEMES.length];

  // Collect up to 2 visual images for the peeking snapshots inside the folder
  const candidateImages: string[] = [];
  if (client.logoUrl) candidateImages.push(client.logoUrl);
  for (const asset of [...client.brandAssets, ...client.referenceFiles]) {
    if (isImageMediaUrl(asset.url, asset.type) && !candidateImages.includes(asset.url)) {
      candidateImages.push(asset.url);
    }
    if (candidateImages.length >= 2) break;
  }

  const leftPreview = candidateImages[0] ?? null;
  const rightPreview = candidateImages[1] ?? null;

  return (
    <motion.div
      role="button"
      tabIndex={0}
      aria-label={`Open ${client.businessName} projects`}
      onClick={onSelect}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect();
        }
      }}
      whileHover={{ y: -4 }}
      transition={{ type: "spring", stiffness: 320, damping: 24 }}
      className="group relative flex cursor-pointer flex-col items-center rounded-3xl px-3 pb-4 pt-5 outline-none focus-visible:ring-2 focus-visible:ring-[#592CE5]/50"
    >
      {/* Hover-Only Delete Action */}
      <div className="absolute right-3 top-2.5 z-30 opacity-0 transition-opacity duration-150 group-hover:opacity-100 focus-within:opacity-100">
        <TileDeleteButton
          ariaLabel={`Delete ${client.businessName} client`}
          onClick={onDelete}
        />
      </div>

      {/* Folder Stack Stage */}
      <div className="relative h-[136px] w-[168px] sm:h-[144px] sm:w-[178px]">
        {/* Soft Ambient Back Glow */}
        <div
          aria-hidden
          className={cn(
            "pointer-events-none absolute -inset-2 rounded-[32px] bg-gradient-to-br opacity-45 blur-xl transition-opacity duration-300 group-hover:opacity-75 dark:opacity-55 dark:group-hover:opacity-85",
            theme.glow
          )}
        />

        {/* Folder Back Tab + Back Wall */}
        <div className="relative h-full w-full">
          <div
            className={cn(
              "absolute left-0 top-0 h-6 w-[64px] rounded-t-xl shadow-xs",
              theme.backTabFill
            )}
          />
          <div
            className={cn(
              "absolute inset-x-0 bottom-0 top-3 rounded-[20px] rounded-tl-none bg-gradient-to-b shadow-sm",
              theme.backFill
            )}
          />

          {/* Left Peeking Polaroid Snapshot */}
          <div
            className="
              absolute left-3.5 top-2 z-10 h-[76px] w-[84px] origin-bottom-left -rotate-6
              overflow-hidden rounded-[12px] border-[3px] border-white bg-white shadow-[0_8px_18px_-6px_rgba(15,12,28,0.35)]
              transition-transform duration-300 ease-out group-hover:-translate-y-2.5 group-hover:-rotate-9
              dark:border-white/95 dark:bg-[#1E1930]
            "
          >
            {leftPreview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={leftPreview}
                alt={client.businessName}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-[#F4F0FC] to-[#DFD5F5] text-[#3E346F] dark:from-[#2D2448] dark:to-[#1B152E] dark:text-[#EADFFF]">
                <span className="font-heading text-base font-extrabold tracking-wide">
                  {getInitials(client.businessName)}
                </span>
              </div>
            )}
          </div>

          {/* Right Peeking Polaroid Snapshot */}
          <div
            className="
              absolute right-3.5 top-2.5 z-10 h-[76px] w-[84px] origin-bottom-right rotate-6
              overflow-hidden rounded-[12px] border-[3px] border-white bg-white shadow-[0_8px_18px_-6px_rgba(15,12,28,0.35)]
              transition-transform duration-300 ease-out group-hover:-translate-y-2 group-hover:rotate-9
              dark:border-white/95 dark:bg-[#1E1930]
            "
          >
            {rightPreview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={rightPreview}
                alt={`${client.businessName} brand`}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="relative flex h-full w-full flex-col justify-between overflow-hidden bg-gradient-to-br from-[#1E1930] via-[#342A5E] to-[#592CE5] p-2 text-white">
                <div className="h-1.5 w-6 rounded-full bg-[#D5FA73]/85" />
                <p className="truncate text-[8.5px] font-semibold tracking-tight text-white/90">
                  {client.contactPerson}
                </p>
              </div>
            )}
          </div>

          {/* Translucent Frosted Glass Front Pocket */}
          <div
            className={cn(
              "absolute inset-x-0 bottom-0 top-[30px] z-20 overflow-hidden rounded-[18px] border border-white/60 bg-gradient-to-b shadow-[0_14px_28px_-10px_rgba(24,18,46,0.32),inset_0_1.5px_0_rgba(255,255,255,0.75)] backdrop-blur-md transition-transform duration-300 group-hover:scale-[1.015] dark:border-white/25 dark:shadow-[0_18px_32px_-12px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.4)]",
              theme.frontBg
            )}
          >
            {/* Subtle Frosted Glass Diagonal Specular Sheen */}
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_20%_0%,rgba(255,255,255,0.45),transparent_58%)] dark:bg-[radial-gradient(ellipse_at_20%_0%,rgba(255,255,255,0.22),transparent_58%)]"
            />

            {/* Cute White-Bordered Die-Cut Studio Sticker Emblem */}
            <div
              className={cn(
                "pointer-events-none absolute z-10 transition-transform duration-300 group-hover:scale-110",
                theme.stickerPos,
                theme.stickerRotate
              )}
            >
              <FolderSticker variant={index} />
            </div>

            {/* Subtle Status Dot on Bottom Edge When Draft or Revision */}
            {(isDraft || hasRevision || (projectCount > 0 && completedCount === projectCount)) && (
              <span
                title={
                  isDraft
                    ? "Draft Client"
                    : hasRevision
                    ? "Revision Requested"
                    : "All Projects Completed"
                }
                className={cn(
                  "absolute right-3 top-3 h-2 w-2 rounded-full ring-2 ring-white/75",
                  isDraft
                    ? "bg-slate-400"
                    : hasRevision
                    ? "bg-amber-400"
                    : "bg-[#22C58B]"
                )}
              />
            )}
          </div>
        </div>
      </div>

      {/* Centered Editorial Title + Minimal Count Pill Below Folder */}
      <div className="mt-3.5 flex max-w-[186px] flex-col items-center text-center">
        <h3 className="line-clamp-1 font-heading text-[15px] font-bold tracking-tight text-foreground transition-colors group-hover:text-[#592CE5] dark:group-hover:text-[#D5FA73]">
          {client.businessName}
        </h3>
        <div className="mt-1.5 flex items-center gap-1.5">
          <span
            className={cn(
              "inline-flex items-center gap-1 rounded-full border border-border/75 bg-surface/85 px-2.5 py-0.5 text-[11px] font-medium shadow-2xs backdrop-blur-sm dark:border-white/12 dark:bg-white/8",
              theme.pillTint
            )}
          >
            {isDraft
              ? "Draft"
              : `${projectCount} ${projectCount === 1 ? "project" : "projects"}`}
          </span>
          {!isDraft && projectCount > 0 && (
            <span className="text-[10.5px] font-medium text-muted-foreground">
              {completedCount}/{projectCount}
            </span>
          )}
        </div>
      </div>
    </motion.div>
  );
}
