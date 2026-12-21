"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { CalendarClock, CheckCircle2, Clock, FolderKanban, RotateCcw } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { TileDeleteButton } from "@/components/projects/DeleteProjectDialog";
import { PreferredTrackBadges } from "@/components/projects/PreferredTrackPicker";
import { VerticalTile, TILE_STAGGER_ITEM } from "@/components/tiles/VerticalTile";
import { cn, getDeadlineMeta } from "@/lib/utils";
import { EnrichedProject, PROJECT_STATUS_META } from "@/types/domain";

interface ProjectTileCardProps {
  project: EnrichedProject;
  currentUserId?: string;
  layoutPrefix?: string;
  projectHrefQuery?: string;
  onDelete?: (project: EnrichedProject) => void;
}

export function ProjectTileCard({
  project,
  currentUserId,
  layoutPrefix = "tile",
  projectHrefQuery = "",
  onDelete,
}: ProjectTileCardProps) {
  const router = useRouter();
  const brandName = project.client?.businessName || project.title;
  const isDraft = project.publicationStatus === "draft";
  const isCompleted = project.status === "completed" || project.status === "internally_approved";
  const isRevision = project.status === "revision_required";
  const deadlineMeta = getDeadlineMeta(project.deadline ?? project.client?.deadline, isCompleted);
  const isAvailable =
    !isDraft &&
    !project.ownerId &&
    !project.ownerNameFallback &&
    project.status === "available";

  const hasClaimRecord = Boolean(project.ownerId || project.ownerNameFallback);
  const completedFallbackWorker =
    !hasClaimRecord && isCompleted
      ? project.collaborators[0] ?? project.responsibleArtDirector ?? null
      : null;
  const activeWorker = project.owner ?? completedFallbackWorker;
  const activeWorkerId = project.ownerId ?? completedFallbackWorker?.id ?? null;
  const ownerName = activeWorker?.fullName || project.ownerNameFallback || "";
  const hasNamedWorker = Boolean(ownerName);
  const hasWorkerBadge = Boolean(hasClaimRecord || completedFallbackWorker);
  const isWorkedByMe = Boolean(activeWorkerId && currentUserId && activeWorkerId === currentUserId);
  const claimedLabel = hasClaimRecord
    ? isWorkedByMe
      ? "Claimed by you"
      : hasNamedWorker
      ? `Claimed by ${ownerName}`
      : "Claimed"
    : completedFallbackWorker
    ? isWorkedByMe
      ? "Claimed by you"
      : `Claimed by ${completedFallbackWorker.fullName}`
    : !isDraft && project.status !== "available"
    ? isCompleted
      ? "Completed"
      : "Claimed"
    : "Unassigned";
  const preferredDeptKeys = project.departments.map((d) => d.departmentKey);
  const statusLabel = isDraft
    ? "Draft"
    : isAvailable
    ? "Available"
    : PROJECT_STATUS_META[project.status]?.label ?? project.status;

  const badgeTone: "neutral" | "indigo" | "lime" | "amber" = isDraft || isAvailable
    ? "neutral"
    : isCompleted
    ? "lime"
    : isRevision
    ? "amber"
    : "indigo";

  const accent = isCompleted ? "lime" : isRevision ? "amber" : isAvailable || isDraft ? "neutral" : "indigo";
  const progressClamped = Math.min(100, Math.max(0, project.progress));
  const circumference = 2 * Math.PI * 34;
  const strokeOffset = circumference - (progressClamped / 100) * circumference;

  const bgImage =
    project.client?.logoUrl ||
    (isCompleted
      ? "/images/tile-review.jpg"
      : isRevision
      ? "/images/tile-tunnel.jpg"
      : "/images/tile-projects.jpg");

  return (
    <motion.div variants={TILE_STAGGER_ITEM}>
      <VerticalTile
        layoutId={`${layoutPrefix}-project-tile-${project.id}`}
        onClick={() => {
          try {
            window.sessionStorage.setItem("datai2i:projectReturnProjectId", project.id);
          } catch {
            // Ignore storage restriction
          }
          router.push(`/projects/${project.id}${projectHrefQuery}`);
        }}
        accent={accent}
        backgroundImage={bgImage}
        ariaLabel={`Open ${brandName} project`}
        topLeft={
          onDelete ? (
            <TileDeleteButton
              ariaLabel={`Delete ${brandName} project`}
              onClick={() => onDelete(project)}
            />
          ) : undefined
        }
        topRight={<Badge variant={badgeTone}>{statusLabel}</Badge>}
        visual={
          <div className="flex flex-col items-center justify-center gap-2.5">
            <div className="relative flex items-center justify-center rounded-full border border-border/50 bg-surface/80 p-1.5 shadow-sm ring-1 ring-inset ring-white/40 backdrop-blur-md dark:border-white/10 dark:bg-[#15121F]/78 dark:ring-white/5">
              <svg className="h-20 w-20 -rotate-90" viewBox="0 0 80 80" aria-hidden>
                <circle
                  cx="40"
                  cy="40"
                  r="34"
                  strokeWidth="4.5"
                  fill="none"
                  className="stroke-border/75"
                />
                <motion.circle
                  cx="40"
                  cy="40"
                  r="34"
                  strokeWidth="4.5"
                  fill="none"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  initial={{ strokeDashoffset: circumference }}
                  animate={{ strokeDashoffset: strokeOffset }}
                  transition={{ duration: 0.45, ease: "easeOut" }}
                  className={cn(
                    isCompleted
                      ? "stroke-[#95C91A] drop-shadow-[0_0_6px_rgba(213,250,115,0.45)] dark:stroke-[#D5FA73]"
                      : isRevision
                      ? "stroke-amber-500"
                      : "stroke-[#592CE5] drop-shadow-[0_0_6px_rgba(89,44,229,0.3)]"
                  )}
                />
              </svg>
              <div
                className={cn(
                  "absolute flex h-10 w-10 items-center justify-center rounded-xl border shadow-xs transition-transform duration-300 group-hover:scale-105",
                  isCompleted
                    ? "border-[#D5FA73]/60 bg-[#D5FA73]/25 text-[#15121F] dark:text-[#D5FA73]"
                    : isRevision
                    ? "border-amber-400/50 bg-amber-500/15 text-amber-600 dark:text-amber-300"
                    : isAvailable || isDraft
                    ? "border-border bg-muted/60 text-muted-foreground"
                    : "border-[#592CE5]/30 bg-[#592CE5]/12 text-[#592CE5] dark:text-[#EADFFF]"
                )}
              >
                {isCompleted ? (
                  <CheckCircle2 className="h-4 w-4" />
                ) : isRevision ? (
                  <RotateCcw className="h-4 w-4" />
                ) : isAvailable || isDraft ? (
                  <Clock className="h-4 w-4" />
                ) : (
                  <FolderKanban className="h-4 w-4" />
                )}
              </div>
            </div>

            {hasWorkerBadge ? (
              <div
                title={claimedLabel}
                className={cn(
                  "flex max-w-[220px] items-center gap-2 rounded-full border px-2.5 py-1 shadow-xs backdrop-blur-md",
                  isCompleted
                    ? "border-[#95C91A]/60 bg-[#D5FA73]/30 text-foreground dark:border-[#D5FA73]/50 dark:bg-[#15121F]/90 dark:text-[#D5FA73]"
                    : isRevision
                    ? "border-amber-400/45 bg-surface/85 text-foreground dark:bg-[#15121F]/80"
                    : isWorkedByMe
                    ? "border-[#95C91A]/55 bg-[#D5FA73]/25 text-foreground dark:border-[#D5FA73]/45 dark:bg-[#D5FA73]/15 dark:text-[#D5FA73]"
                    : "border-[#592CE5]/35 bg-surface/85 text-foreground dark:bg-[#15121F]/80"
                )}
              >
                <Avatar
                  name={ownerName || claimedLabel}
                  src={activeWorker?.avatarUrl}
                  size="sm"
                  className="h-5 w-5 text-[9px]"
                />
                <span className="truncate text-xs font-semibold tracking-tight">
                  {claimedLabel}
                </span>
              </div>
            ) : (
              <span className="rounded-full border border-border/60 bg-surface/70 px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground backdrop-blur-md dark:bg-[#15121F]/65">
                {claimedLabel}
              </span>
            )}

            {deadlineMeta && (
              <div
                title={deadlineMeta.label}
                className={cn(
                  "inline-flex max-w-[225px] items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold shadow-2xs backdrop-blur-md",
                  deadlineMeta.tone === "danger"
                    ? "border-rose-500/60 bg-rose-500/18 text-rose-700 dark:border-rose-400/55 dark:bg-rose-950/80 dark:text-rose-200"
                    : deadlineMeta.tone === "amber"
                    ? "border-amber-500/60 bg-amber-500/18 text-amber-800 dark:border-amber-400/55 dark:bg-amber-950/80 dark:text-amber-200"
                    : deadlineMeta.tone === "lime"
                    ? "border-[#95C91A]/50 bg-[#D5FA73]/25 text-[#15121F] dark:border-[#D5FA73]/40 dark:bg-[#15121F]/80 dark:text-[#D5FA73]"
                    : "border-[#592CE5]/45 bg-[#EADFFF]/85 text-[#3E346F] dark:border-[#EADFFF]/30 dark:bg-[#3E346F]/70 dark:text-[#EADFFF]"
                )}
              >
                {deadlineMeta.isUrgent && (
                  <span
                    className={cn(
                      "h-1.5 w-1.5 shrink-0 rounded-full animate-pulse",
                      deadlineMeta.tone === "danger" ? "bg-rose-500" : "bg-amber-500"
                    )}
                  />
                )}
                <CalendarClock className="h-3 w-3 shrink-0" />
                <span className="truncate">{deadlineMeta.shortLabel}</span>
              </div>
            )}

            <PreferredTrackBadges departmentKeys={preferredDeptKeys} />
          </div>
        }
        footer={
          <div className="flex items-end justify-between gap-2">
            <h3 className="font-heading text-base font-semibold tracking-tight text-foreground line-clamp-2">
              {brandName}
            </h3>
            <span className="shrink-0 text-xs font-semibold tabular-nums text-foreground/80">
              {progressClamped}%
            </span>
          </div>
        }
      />
    </motion.div>
  );
}
