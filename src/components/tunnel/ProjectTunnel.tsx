"use client";

import React from "react";
import { motion } from "framer-motion";
import { Check, RotateCcw, CircleDot, Clock } from "lucide-react";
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

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <div className="flex flex-wrap items-center gap-2">
          {artDirectorName && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-surface/75 px-2.5 py-0.5 backdrop-blur-sm">
              Art Director <strong className="font-semibold text-foreground">{artDirectorName}</strong>
            </span>
          )}
          <span className="inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-surface/75 px-2.5 py-0.5 backdrop-blur-sm">
            Owner{" "}
            <strong className="font-semibold text-foreground">
              {ownerName || "Unassigned · Available"}
            </strong>
          </span>
          <span className="inline-flex items-center gap-1 px-1">
            <Clock className="h-3.5 w-3.5" />
            Updated {formatDateTime(lastActivityAt)}
          </span>
        </div>

        <span className="rounded-full border border-[#592CE5]/30 bg-[#592CE5]/12 px-3 py-0.5 text-[11px] font-semibold tabular-nums text-[#3E346F] dark:border-[#EADFFF]/20 dark:text-[#EADFFF]">
          {progress}% Complete
        </span>
      </div>

      {/* Connected Optical Progress Bar */}
      <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-muted/90">
        <motion.div
          initial={{ width: 0 }}
          animate={{ width: `${Math.min(100, Math.max(0, progress))}%` }}
          transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
          className={cn(
            "h-full rounded-full shadow-xs",
            status === "completed" || status === "internally_approved"
              ? "bg-gradient-to-r from-[#87BD12] to-[#D5FA73]"
              : isRevision
              ? "bg-gradient-to-r from-amber-500 to-amber-300"
              : "bg-gradient-to-r from-[#3E346F] via-[#592CE5] to-[#9E88FF]"
          )}
        />
      </div>

      {isRevision && (
        <motion.div
          initial={{ opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex items-center gap-2 rounded-2xl border border-amber-400/50 bg-amber-50/85 px-3.5 py-2 text-xs text-amber-950 dark:border-amber-600/40 dark:bg-amber-950/35 dark:text-amber-200"
        >
          <RotateCcw className="h-3.5 w-3.5 shrink-0" />
          <span>
            <strong>Revision Loop Active:</strong> Returned from Art Director Review back to Production.
          </span>
        </motion.div>
      )}

      {publicationStatus === "draft" ? (
        <div className="rounded-2xl border border-dashed border-border bg-muted/40 px-4 py-3 text-xs text-muted-foreground">
          Project is currently a private <strong>Draft</strong>. Publish it so team members can claim and start work.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-6">
          {STAGES.map((stage, idx) => {
            const done = idx < activeIdx || (idx === 5 && status === "completed");
            const active = idx === activeIdx && status !== "completed";
            const revisionActive = isRevision && idx === 2;

            const timestamp =
              idx === 0 && publishedAt
                ? formatDateTime(publishedAt)
                : idx === 1 && claimedAt
                ? formatDateTime(claimedAt)
                : active
                ? formatDateTime(lastActivityAt)
                : null;

            return (
              <motion.div
                key={stage.key}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.24, delay: idx * 0.04 }}
                className={cn(
                  "relative flex items-center justify-between gap-3 rounded-2xl border px-3.5 py-3 ring-1 ring-inset ring-white/25 backdrop-blur-md transition-all md:flex-col md:items-start md:justify-between dark:ring-white/5",
                  done
                    ? "border-[#D5FA73]/65 bg-[#D5FA73]/16 shadow-2xs dark:bg-[#D5FA73]/12"
                    : revisionActive
                    ? "border-amber-400/75 bg-amber-50/80 shadow-2xs dark:border-amber-500/60 dark:bg-amber-950/40"
                    : active
                    ? "border-[#592CE5]/65 bg-[#592CE5]/14 shadow-md shadow-[#592CE5]/15 ring-[#592CE5]/25 dark:border-[#EADFFF]/40 dark:bg-[#3E346F]/50"
                    : "border-border/75 bg-surface/65"
                )}
              >
                <div className="flex items-center gap-2">
                  <span
                    className={cn(
                      "flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold",
                      done
                        ? "bg-[#D5FA73] text-[#15121F]"
                        : revisionActive
                        ? "bg-amber-500 text-white"
                        : active
                        ? "bg-[#592CE5] text-white shadow-sm shadow-[#592CE5]/40"
                        : "bg-muted text-muted-foreground"
                    )}
                  >
                    {done ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : revisionActive ? (
                      <RotateCcw className="h-3 w-3" />
                    ) : active ? (
                      <CircleDot className="h-3.5 w-3.5" />
                    ) : (
                      idx + 1
                    )}
                  </span>
                  <span className="text-xs font-semibold text-foreground">
                    {revisionActive ? "Revision Required" : stage.label}
                  </span>
                </div>

                <div className="text-right text-[11px] text-muted-foreground md:text-left">
                  {idx === 1 && ownerName ? (
                    <span className="block truncate font-medium text-foreground/90">
                      {ownerName}
                    </span>
                  ) : null}
                  {timestamp ? (
                    <span className="block">{timestamp}</span>
                  ) : (
                    <span className="opacity-70">Pending</span>
                  )}
                </div>
              </motion.div>
            );
          })}
        </div>
      )}
    </div>
  );
}
