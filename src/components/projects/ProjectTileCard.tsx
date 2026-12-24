"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { ArrowRight, CalendarClock, CheckCircle2, Clock, FolderKanban, RotateCcw } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { TileDeleteButton } from "@/components/projects/DeleteProjectDialog";
import { PreferredTrackBadges } from "@/components/projects/PreferredTrackPicker";
import { VerticalTile, TILE_STAGGER_ITEM } from "@/components/tiles/VerticalTile";
import { notifyRouteHint } from "@/lib/navigation/routeTransitionStore";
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
  projectHrefQuery = "",
  onDelete,
}: ProjectTileCardProps) {
  const router = useRouter();
  const brandName = project.client?.businessName || project.title;
  const isDraft = project.publicationStatus === "draft";
  const isCompleted = project.status === "completed";
  const isApprovedStage =
    project.status === "internally_approved" ||
    project.status === "sent_to_client" ||
    project.status === "client_approved";
  const isRevision = project.status === "revision_required";
  const deadlineMeta = getDeadlineMeta(
    project.deadline ?? project.client?.deadline,
    isCompleted || isApprovedStage
  );
  const isAvailable =
    !isDraft &&
    !project.ownerId &&
    !project.ownerNameFallback &&
    project.status === "available";

  const hasClaimRecord = Boolean(project.ownerId || project.ownerNameFallback);
  const completedFallbackWorker =
    !hasClaimRecord && (isCompleted || isApprovedStage)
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
    : isCompleted || isApprovedStage
      ? "lime"
      : isRevision
        ? "amber"
        : "indigo";

  const accent = isCompleted
    ? "lime"
    : isRevision
      ? "amber"
      : isAvailable || isDraft
        ? "neutral"
        : "indigo";
  const progressClamped = Math.min(100, Math.max(0, isCompleted ? 100 : project.progress));
  const tunnelStageIdx = isDraft
    ? -1
    : isCompleted
      ? 5
      : isApprovedStage
        ? 4
        : project.status === "submitted" || project.status === "art_director_review"
          ? 3
          : project.status === "in_progress" || isRevision
            ? 2
            : project.status === "claimed"
              ? 1
              : 0;
  const miniStages = [
    { label: "Published", color: "#22C58B" },
    { label: "Claimed", color: "#0FB5B0" },
    { label: isRevision ? "Revision" : "In Progress", color: isRevision ? "#F59E0B" : "#0A94C8" },
    { label: "Under Review", color: "#1371C8" },
    { label: "Approved", color: "#1D4ED8" },
    { label: "Completed", color: "#4F46E5" },
  ];
  const hasClientPhoto = Boolean(project.client?.logoUrl);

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
        layoutId={`shared-project-tile-${project.id}`}
        onClick={() => {
          notifyRouteHint({ kind: "project-open", projectId: project.id });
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
        topRight={
          <Badge variant={badgeTone} className="backdrop-blur-md">
            {statusLabel}
          </Badge>
        }
        visual={
          hasClientPhoto ? (
            <div className="h-full w-full" aria-hidden />
          ) : (
            <div
              className={cn(
                "flex h-14 w-14 items-center justify-center rounded-2xl border bg-surface/70 shadow-sm backdrop-blur-md transition-transform duration-300 group-hover:scale-105 dark:bg-[#15121F]/65",
                isCompleted
                  ? "border-[#D5FA73]/50 text-[#15121F] dark:text-[#D5FA73]"
                  : isRevision
                    ? "border-amber-400/50 text-amber-600 dark:text-amber-300"
                    : isAvailable || isDraft
                      ? "border-border/70 text-muted-foreground"
                      : "border-[#592CE5]/30 text-[#592CE5] dark:text-[#EADFFF]"
              )}
            >
              {isCompleted ? (
                <CheckCircle2 className="h-6 w-6" />
              ) : isRevision ? (
                <RotateCcw className="h-6 w-6" />
              ) : isAvailable || isDraft ? (
                <Clock className="h-6 w-6" />
              ) : (
                <FolderKanban className="h-6 w-6" />
              )}
            </div>
          )
        }
        footer={
          <div className="space-y-2">
            {(deadlineMeta || preferredDeptKeys.length > 0) && (
              <div className="flex flex-wrap items-center gap-1.5">
                {deadlineMeta && (
                  <span
                    title={deadlineMeta.label}
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold backdrop-blur-md",
                      deadlineMeta.tone === "danger"
                        ? "bg-rose-500/20 text-rose-700 dark:text-rose-200"
                        : deadlineMeta.tone === "amber"
                          ? "bg-amber-500/20 text-amber-800 dark:text-amber-200"
                          : deadlineMeta.tone === "lime"
                            ? "bg-[#D5FA73]/25 text-[#15121F] dark:text-[#D5FA73]"
                            : "bg-[#EADFFF]/80 text-[#3E346F] dark:bg-white/10 dark:text-[#EADFFF]"
                    )}
                  >
                    {deadlineMeta.isUrgent && (
                      <span
                        className={cn(
                          "h-1.5 w-1.5 rounded-full animate-pulse",
                          deadlineMeta.tone === "danger" ? "bg-rose-500" : "bg-amber-500"
                        )}
                      />
                    )}
                    <CalendarClock className="h-2.5 w-2.5 shrink-0" />
                    <span className="truncate">{deadlineMeta.shortLabel}</span>
                  </span>
                )}
                <PreferredTrackBadges departmentKeys={preferredDeptKeys} />
              </div>
            )}

            <div className="flex items-baseline justify-between gap-2">
              <h3 className="font-heading text-base font-bold tracking-tight text-foreground line-clamp-1">
                {brandName}
              </h3>
              <span className="shrink-0 text-[11px] font-semibold tabular-nums text-muted-foreground">
                {progressClamped}%
              </span>
            </div>

            <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
              <div className="flex min-w-0 items-center gap-1.5">
                {hasWorkerBadge && (
                  <Avatar
                    name={ownerName || claimedLabel}
                    src={activeWorker?.avatarUrl}
                    size="sm"
                    className="h-4 w-4 text-[8px]"
                  />
                )}
                <span
                  className={cn(
                    "truncate font-medium",
                    isWorkedByMe
                      ? "text-[#3E346F] dark:text-[#D5FA73]"
                      : hasWorkerBadge
                        ? "text-foreground/85"
                        : "text-muted-foreground"
                  )}
                >
                  {claimedLabel}
                </span>
              </div>
              <ArrowRight className="h-3.5 w-3.5 shrink-0 transition-transform duration-200 group-hover:translate-x-1 group-hover:text-foreground" />
            </div>

            {/* Compact 6-Stage Mini Tunnel Progress Strip Reflecting Live Stage */}
            <div
              className="relative flex items-center justify-between pt-0.5"
              title={`Stage ${tunnelStageIdx >= 0 ? tunnelStageIdx + 1 : 0}/6 · ${statusLabel}`}
            >
              <div className="pointer-events-none absolute inset-x-1 top-1/2 h-[2px] -translate-y-1/2 rounded-full bg-border/55 dark:bg-white/12">
                <motion.div
                  initial={{ width: 0 }}
                  animate={{
                    width: `${tunnelStageIdx <= 0 ? 0 : (tunnelStageIdx / (miniStages.length - 1)) * 100}%`,
                  }}
                  transition={{ duration: 0.45, ease: "easeOut" }}
                  className={cn(
                    "h-full rounded-full",
                    isCompleted
                      ? "bg-gradient-to-r from-[#22C58B] via-[#0A94C8] to-[#95C91A]"
                      : isRevision
                        ? "bg-amber-500"
                        : "bg-gradient-to-r from-[#22C58B] via-[#0A94C8] to-[#592CE5]"
                  )}
                />
              </div>
              {miniStages.map((st, idx) => {
                const reached = idx <= tunnelStageIdx;
                const current = idx === tunnelStageIdx;
                return (
                  <span
                    key={st.label}
                    title={`0${idx + 1} ${st.label}`}
                    style={
                      reached
                        ? {
                            backgroundColor: isCompleted && idx === 5 ? "#95C91A" : st.color,
                            boxShadow: current ? `0 0 8px ${st.color}88` : undefined,
                          }
                        : undefined
                    }
                    className={cn(
                      "relative z-10 h-2 w-2 rounded-full border transition-all",
                      reached
                        ? "border-white dark:border-[#171324]"
                        : "border-border/70 bg-surface dark:border-white/20 dark:bg-[#1E1930]",
                      current && "scale-125"
                    )}
                  />
                );
              })}
            </div>
          </div>
        }
      />
    </motion.div>
  );
}
