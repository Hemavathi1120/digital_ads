"use client";

import React, { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { RotateCcw, Clock } from "lucide-react";
import { cn, formatDateTime } from "@/lib/utils";
import { ProjectStatus } from "@/types/domain";

interface ProjectTunnelProps {
  status: ProjectStatus;
  publicationStatus: "draft" | "published";
  progress: number;
  ownerName: string | null;
  artDirectorName: string | null;
  publishedAt: string | null;
  claimedAt: string | null;
  lastActivityAt: string;
}

const STAGES: Array<{ key: string; label: string }> = [
  { key: "published", label: "Published" },
  { key: "claimed", label: "Claimed" },
  { key: "in_progress", label: "In Progress" },
  { key: "submitted", label: "Under Review" },
  { key: "internally_approved", label: "Approved" },
  { key: "completed", label: "Completed" },
];

function resolveStageIndex(status: ProjectStatus, pub: "draft" | "published"): number {
  if (pub === "draft") return -1;
  switch (status) {
    case "available":
      return 0;
    case "claimed":
      return 1;
    case "in_progress":
    case "revision_required":
      return 2;
    case "submitted":
    case "art_director_review":
      return 3;
    case "internally_approved":
    case "sent_to_client":
    case "client_approved":
      return 4;
    case "completed":
      return 5;
    default:
      return 0;
  }
}

export function ProjectTunnel({
  status,
  publicationStatus,
  progress,
  ownerName,
  artDirectorName,
  publishedAt,
  claimedAt,
  lastActivityAt,
}: ProjectTunnelProps) {
  const activeIdx = resolveStageIndex(status, publicationStatus);
  const isRevision = status === "revision_required";
  const clampedProgress = Math.min(100, Math.max(0, progress));
  const [hoveredStageKey, setHoveredStageKey] = useState<string | null>(null);
  const [hoveredProgress, setHoveredProgress] = useState(false);

  const activeStageLabel =
    publicationStatus === "draft"
      ? "Private Draft"
      : isRevision
      ? "Revision Required"
      : STAGES[Math.max(0, activeIdx)]?.label ?? "Published";

  const STAGE_DESCRIPTIONS: Record<string, string> = {
    published: "Brief published by Art Director and visible to studio.",
    claimed: ownerName
      ? `Exclusively claimed by ${ownerName}.`
      : "Awaiting team member claim.",
    in_progress: revisionActiveLabel(isRevision),
    submitted: "Deliverable submitted for Art Director review.",
    internally_approved: "Approved internally and ready for client delivery.",
    completed: "Final client approval recorded & engagement completed.",
  };

  return (
    <div className="space-y-1.5">
      {isRevision && (
        <motion.div
          initial={{ opacity: 0, y: -3 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex items-center gap-1.5 rounded-xl border border-amber-400/50 bg-amber-50/85 px-2.5 py-1 text-[11px] text-amber-950 dark:border-amber-600/40 dark:bg-amber-950/35 dark:text-amber-200"
        >
          <RotateCcw className="h-3 w-3 shrink-0" />
          <span>
            <strong>Revision Loop Active:</strong> Returned from review back to Production.
          </span>
        </motion.div>
      )}

      {publicationStatus === "draft" ? (
        <div className="rounded-xl border border-dashed border-border bg-muted/40 px-3 py-1.5 text-[11px] text-muted-foreground">
          Private <strong>Draft</strong> — publish so team members can claim and start work.
        </div>
      ) : (
        <div className="flex items-center gap-3 pt-0.5">
          {/* Connected Circular Pipeline Rail */}
          <div className="relative flex flex-1 items-center justify-between">
            {/* Optical Track Running Through Circle Centers */}
            <div className="pointer-events-none absolute inset-x-6 top-1/2 h-[3px] -translate-y-1/2 overflow-hidden rounded-full bg-muted/90 sm:inset-x-7 md:inset-x-8 dark:bg-white/10">
              <motion.div
                initial={{ width: 0 }}
                animate={{ width: `${clampedProgress}%` }}
                transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                className={cn(
                  "h-full rounded-full",
                  status === "completed" || status === "internally_approved"
                    ? "bg-gradient-to-r from-[#87BD12] to-[#D5FA73]"
                    : isRevision
                    ? "bg-gradient-to-r from-amber-500 to-amber-300"
                    : "bg-gradient-to-r from-[#3E346F] via-[#592CE5] to-[#9E88FF]"
                )}
              />
            </div>

            {STAGES.map((stage, idx) => {
              const done = idx < activeIdx || (idx === 5 && status === "completed");
              const active = idx === activeIdx && status !== "completed";
              const revisionActive = isRevision && idx === 2;
              const isHovered = hoveredStageKey === stage.key;

              const timestamp =
                idx === 0 && publishedAt
                  ? formatDateTime(publishedAt)
                  : idx === 1 && claimedAt
                  ? formatDateTime(claimedAt)
                  : active
                  ? formatDateTime(lastActivityAt)
                  : null;

              const stateLabel = revisionActive
                ? "Revision Loop"
                : done
                ? "Completed"
                : active
                ? "Active Stage"
                : "Pending";

              return (
                <motion.div
                  key={stage.key}
                  onMouseEnter={() => setHoveredStageKey(stage.key)}
                  onMouseLeave={() =>
                    setHoveredStageKey((prev) => (prev === stage.key ? null : prev))
                  }
                  onFocus={() => setHoveredStageKey(stage.key)}
                  onBlur={() =>
                    setHoveredStageKey((prev) => (prev === stage.key ? null : prev))
                  }
                  tabIndex={0}
                  aria-label={`${revisionActive ? "Revision Required" : stage.label} (${stateLabel})`}
                  whileHover={{ scale: 1.09, y: -2 }}
                  transition={{ type: "spring", stiffness: 340, damping: 22 }}
                  className={cn(
                    "relative z-10 flex h-12 w-12 cursor-default flex-col items-center justify-center gap-0.5 rounded-full border px-1 text-center transition-shadow outline-none focus-visible:ring-2 focus-visible:ring-[#592CE5] sm:h-14 sm:w-14 md:h-[62px] md:w-[62px]",
                    done
                      ? "border-[#95C91A]/85 bg-[#D5FA73] text-[#15121F] shadow-sm shadow-[#D5FA73]/35"
                      : revisionActive
                      ? "border-amber-400 bg-amber-500 text-white ring-4 ring-amber-500/20 shadow-sm"
                      : active
                      ? "border-[#EADFFF]/75 bg-[#592CE5] text-white ring-4 ring-[#592CE5]/20 shadow-md shadow-[#592CE5]/35"
                      : "border-border/90 bg-surface text-muted-foreground shadow-2xs hover:border-[#592CE5]/50 hover:text-foreground dark:bg-[#171324]"
                  )}
                >
                  <span
                    className={cn(
                      "h-1.5 w-1.5 shrink-0 rounded-full",
                      done
                        ? "bg-[#15121F]/65"
                        : revisionActive
                        ? "bg-white animate-pulse"
                        : active
                        ? "bg-[#D5FA73] animate-pulse"
                        : "bg-muted-foreground/45"
                    )}
                  />
                  <span className="line-clamp-2 text-[8.5px] font-semibold leading-[1.12] tracking-tight sm:text-[9.5px] md:text-[10px]">
                    {revisionActive ? "Revision" : stage.label}
                  </span>

                  <AnimatePresence>
                    {isHovered && (
                      <motion.div
                        initial={{ opacity: 0, y: 5, scale: 0.96 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 5, scale: 0.96 }}
                        transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                        className={cn(
                          "pointer-events-none absolute top-full z-50 mt-2.5 w-60 rounded-2xl border border-border/90 bg-surface/98 p-3 text-left text-[11px] font-normal shadow-[0_18px_40px_-12px_rgba(21,18,31,0.28)] ring-1 ring-inset ring-white/60 backdrop-blur-2xl dark:border-[#EADFFF]/18 dark:bg-[#171324]/98 dark:ring-white/10",
                          idx <= 1 ? "left-0" : idx >= 4 ? "right-0" : "left-1/2 -translate-x-1/2"
                        )}
                      >
                        <div className="flex items-center justify-between gap-2 border-b border-border/60 pb-1.5">
                          <span className="font-heading font-bold text-foreground">
                            {revisionActive ? "Revision Required" : stage.label}
                          </span>
                          <span
                            className={cn(
                              "rounded-full px-2 py-0.5 text-[9.5px] font-semibold",
                              done
                                ? "bg-[#D5FA73]/40 text-[#15121F] dark:bg-[#D5FA73]/20 dark:text-[#D5FA73]"
                                : revisionActive
                                ? "bg-amber-500/20 text-amber-700 dark:text-amber-300"
                                : active
                                ? "bg-[#592CE5]/15 text-[#3E346F] dark:bg-[#592CE5]/35 dark:text-[#EADFFF]"
                                : "bg-muted text-muted-foreground"
                            )}
                          >
                            {stateLabel}
                          </span>
                        </div>

                        <p className="mt-1.5 leading-relaxed text-muted-foreground">
                          {STAGE_DESCRIPTIONS[stage.key]}
                        </p>

                        <div className="mt-2 space-y-1 border-t border-border/50 pt-1.5 text-[10.5px] text-muted-foreground">
                          {idx === 0 && artDirectorName && (
                            <p className="flex justify-between gap-2">
                              <span>Published by</span>
                              <strong className="font-medium text-foreground">{artDirectorName}</strong>
                            </p>
                          )}
                          {idx >= 1 && idx <= 4 && ownerName && (
                            <p className="flex justify-between gap-2">
                              <span>Responsible</span>
                              <strong className="font-medium text-foreground">{ownerName}</strong>
                            </p>
                          )}
                          <p className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1">
                              <Clock className="h-3 w-3" />
                              Timestamp
                            </span>
                            <span className="font-medium text-foreground">
                              {timestamp ?? "Awaiting stage"}
                            </span>
                          </p>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </motion.div>
              );
            })}
          </div>

          {/* Right Percentage Pill (Hover for overall summary) */}
          <div
            className="relative shrink-0"
            onMouseEnter={() => setHoveredProgress(true)}
            onMouseLeave={() => setHoveredProgress(false)}
          >
            <span className="inline-flex cursor-default items-center rounded-full border border-[#592CE5]/25 bg-[#592CE5]/10 px-2.5 py-0.5 font-mono text-[10px] font-bold tabular-nums text-[#3E346F] dark:border-[#EADFFF]/20 dark:bg-[#592CE5]/25 dark:text-[#EADFFF]">
              {clampedProgress}%
            </span>

            <AnimatePresence>
              {hoveredProgress && (
                <motion.div
                  initial={{ opacity: 0, y: 4, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 4, scale: 0.97 }}
                  transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                  className="pointer-events-none absolute right-0 top-full z-50 mt-2 w-64 rounded-2xl border border-border/90 bg-surface/98 p-3 text-[11px] shadow-[0_18px_40px_-12px_rgba(21,18,31,0.28)] ring-1 ring-inset ring-white/60 backdrop-blur-2xl dark:border-[#EADFFF]/18 dark:bg-[#171324]/98 dark:ring-white/10"
                >
                  <div className="flex items-center justify-between border-b border-border/60 pb-1.5">
                    <span className="font-heading font-bold text-foreground">
                      {activeStageLabel}
                    </span>
                    <span className="rounded-full bg-[#592CE5]/12 px-2 py-0.5 font-mono text-[10px] font-bold text-[#3E346F] dark:bg-[#D5FA73]/15 dark:text-[#D5FA73]">
                      {clampedProgress}% Complete
                    </span>
                  </div>
                  <div className="mt-2 space-y-1 text-muted-foreground">
                    {artDirectorName && (
                      <p className="flex justify-between gap-2">
                        <span>Art Director</span>
                        <strong className="font-medium text-foreground">{artDirectorName}</strong>
                      </p>
                    )}
                    <p className="flex justify-between gap-2">
                      <span>Owner</span>
                      <strong className="font-medium text-foreground">
                        {ownerName || "Unassigned"}
                      </strong>
                    </p>
                    <p className="flex justify-between gap-2">
                      <span>Last Activity</span>
                      <span className="text-foreground">{formatDateTime(lastActivityAt)}</span>
                    </p>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      )}
    </div>
  );
}

function revisionActiveLabel(isRevision: boolean): string {
  return isRevision
    ? "Revision requested — active updates underway by responsible team member."
    : "Creative production, assets, and prompt versions in progress.";
}
