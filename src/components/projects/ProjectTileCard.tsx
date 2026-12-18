"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { CheckCircle2, Clock, FolderKanban, RotateCcw, Trash2 } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { PreferredTrackBadges } from "@/components/projects/PreferredTrackPicker";
import { VerticalTile, TILE_STAGGER_ITEM } from "@/components/tiles/VerticalTile";
import { cn } from "@/lib/utils";
import { EnrichedProject, PROJECT_STATUS_META } from "@/types/domain";

interface ProjectTileCardProps {
  project: EnrichedProject;
  layoutPrefix?: string;
  onDelete?: (project: EnrichedProject) => void;
}

export function ProjectTileCard({ project, layoutPrefix = "tile", onDelete }: ProjectTileCardProps) {
  const router = useRouter();
  const brandName = project.client?.businessName || project.title;
  const isDraft = project.publicationStatus === "draft";
  const isCompleted = project.status === "completed" || project.status === "internally_approved";
  const isRevision = project.status === "revision_required";
  const isAvailable = !isDraft && !project.ownerId && project.status === "available";

  const isClaimed = Boolean(project.ownerId);
  const ownerName = project.owner?.fullName || (isClaimed ? "Team Member" : "");
  const claimedLabel = isClaimed ? `Claimed by ${ownerName}` : "Unassigned";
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
        onClick={() => router.push(`/projects/${project.id}`)}
        accent={accent}
        backgroundImage={bgImage}
        ariaLabel={`Open ${brandName} project`}
        topLeft={
          onDelete ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onDelete(project);
              }}
              onKeyDown={(e) => e.stopPropagation()}
              aria-label={`Delete ${brandName} project`}
              title="Delete project"
              className="flex h-7 w-7 items-center justify-center rounded-full border border-border/80 bg-surface/85 text-muted-foreground shadow-2xs backdrop-blur-md transition-colors hover:border-rose-400/60 hover:bg-rose-500/15 hover:text-rose-600 dark:bg-[#15121F]/80 dark:hover:text-rose-400"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          ) : undefined
        }
        topRight={<Badge variant={badgeTone}>{statusLabel}</Badge>}
        visual={
          <div className="flex flex-col items-center justify-center gap-2">
            <div className="relative flex items-center justify-center rounded-full bg-surface/75 p-1.5 shadow-sm backdrop-blur-md dark:bg-[#15121F]/70">
              <svg className="h-20 w-20 -rotate-90" viewBox="0 0 80 80" aria-hidden>
                <circle
                  cx="40"
                  cy="40"
                  r="34"
                  strokeWidth="4"
                  fill="none"
                  className="stroke-border/80"
                />
                <motion.circle
                  cx="40"
                  cy="40"
                  r="34"
                  strokeWidth="4"
                  fill="none"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  initial={{ strokeDashoffset: circumference }}
                  animate={{ strokeDashoffset: strokeOffset }}
                  transition={{ duration: 0.45, ease: "easeOut" }}
                  className={cn(
                    isCompleted
                      ? "stroke-[#95C91A] dark:stroke-[#D5FA73]"
                      : isRevision
                      ? "stroke-amber-500"
                      : "stroke-[#592CE5]"
                  )}
                />
              </svg>
              <div
                className={cn(
                  "absolute flex h-10 w-10 items-center justify-center rounded-xl border shadow-xs",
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

            {isClaimed ? (
              <div
                title={claimedLabel}
                className={cn(
                  "flex max-w-[220px] items-center gap-2 rounded-full border px-2.5 py-1 shadow-xs backdrop-blur-md",
                  isCompleted
                    ? "border-[#D5FA73]/50 bg-[#D5FA73]/20 text-foreground dark:bg-[#15121F]/80 dark:text-[#D5FA73]"
                    : isRevision
                    ? "border-amber-400/45 bg-surface/85 text-foreground dark:bg-[#15121F]/80"
                    : "border-[#592CE5]/35 bg-surface/85 text-foreground dark:bg-[#15121F]/80"
                )}
              >
                <Avatar
                  name={ownerName}
                  src={project.owner?.avatarUrl}
                  size="sm"
                  className="h-5 w-5 text-[9px]"
                />
                <span className="truncate text-xs font-semibold tracking-tight">
                  {claimedLabel}
                </span>
              </div>
            ) : (
              <span className="rounded-full border border-border/60 bg-surface/70 px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground backdrop-blur-md dark:bg-[#15121F]/65">
                Unassigned
              </span>
            )}

            <PreferredTrackBadges departmentKeys={preferredDeptKeys} />
          </div>
        }
        footer={
          <div className="space-y-1.5">
            <h3 className="font-heading text-base font-semibold tracking-tight text-foreground line-clamp-2">
              {brandName}
            </h3>
            <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
              <span className="truncate font-medium text-foreground/85">{claimedLabel}</span>
              <span className="font-semibold tabular-nums text-foreground/80">
                {progressClamped}%
              </span>
            </div>
          </div>
        }
      />
    </motion.div>
  );
}
