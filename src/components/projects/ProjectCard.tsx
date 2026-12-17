"use client";

import React, { useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { Calendar, ArrowUpRight, Hand, AlertCircle } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Avatar, ProgressBar } from "@/components/ui/avatar";
import { useAppContext } from "@/components/providers/AppProviders";
import { formatDate } from "@/lib/utils";
import {
  EnrichedProject,
  PROJECT_STATUS_META,
  ProjectPriority,
} from "@/types/domain";

const PRIORITY_TONE: Record<ProjectPriority, "neutral" | "indigo" | "amber" | "danger"> = {
  low: "neutral",
  medium: "indigo",
  high: "amber",
  urgent: "danger",
};

interface ProjectCardProps {
  project: EnrichedProject;
  canClaim?: boolean;
  onClaimed?: () => void;
  hrefPrefix?: string;
}

export function ProjectCard({
  project,
  canClaim = false,
  onClaimed,
  hrefPrefix = "/projects",
}: ProjectCardProps) {
  const { toast } = useAppContext();
  const [claiming, setClaiming] = useState(false);
  const [renderNow] = useState(() => Date.now());

  const statusMeta = PROJECT_STATUS_META[project.status];
  const isOverdue =
    project.deadline &&
    project.status !== "completed" &&
    new Date(project.deadline).getTime() < renderNow;

  async function handleClaim(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    setClaiming(true);
    try {
      const res = await fetch(`/api/projects/${project.id}/claim`, { method: "POST" });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        toast({
          title: res.status === 409 ? "Already Claimed" : "Claim Failed",
          description: data.error || "Unable to claim this project.",
          variant: "warning",
        });
        setClaiming(false);
        onClaimed?.();
        return;
      }
      toast({
        title: "Project Claimed",
        description: `You now own "${project.title}".`,
        variant: "success",
      });
      onClaimed?.();
    } catch {
      toast({ title: "Network error", variant: "error" });
    } finally {
      setClaiming(false);
    }
  }

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
    >
      <Card className="group flex h-full flex-col justify-between p-5 transition-all hover:border-[#554985]/50 hover:shadow-md">
        <div className="space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <Avatar
                name={project.client?.businessName ?? "Client"}
                src={project.client?.logoUrl}
                size="sm"
              />
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-muted-foreground">
                  {project.client?.businessName ?? "Client"}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <Badge variant={PRIORITY_TONE[project.priority]}>
                {project.priority}
              </Badge>
              <Badge variant={statusMeta.tone}>{statusMeta.label}</Badge>
            </div>
          </div>

          <div>
            <Link
              href={`${hrefPrefix}/${project.id}`}
              className="font-display text-base font-semibold text-foreground hover:text-primary inline-flex items-center gap-1"
            >
              <span>{project.title}</span>
              <ArrowUpRight className="h-3.5 w-3.5 opacity-0 transition-opacity group-hover:opacity-100" />
            </Link>
            <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
              {project.requirements || project.description}
            </p>
          </div>

          {project.services.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {project.services.slice(0, 3).map((s) => (
                <span
                  key={s.id}
                  className="rounded-md bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground"
                >
                  {s.name}
                </span>
              ))}
              {project.services.length > 3 && (
                <span className="rounded-md bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
                  +{project.services.length - 3}
                </span>
              )}
            </div>
          )}

          {project.blockingReason && (
            <div className="flex items-start gap-1.5 rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span className="line-clamp-2">{project.blockingReason}</span>
            </div>
          )}
        </div>

        <div className="mt-4 space-y-3 border-t border-border pt-3">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-muted-foreground">Progress</span>
              <span className="font-semibold text-foreground">{project.progress}%</span>
            </div>
            <ProgressBar value={project.progress} lime={project.status === "completed"} />
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              {project.owner ? (
                <>
                  <Avatar name={project.owner.fullName} src={project.owner.avatarUrl} size="sm" />
                  <span className="truncate text-xs font-medium text-foreground">
                    {project.owner.fullName}
                  </span>
                </>
              ) : (
                <span className="text-xs italic text-muted-foreground">Unclaimed</span>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {project.deadline && (
                <span
                  className={`inline-flex items-center gap-1 text-[11px] ${
                    isOverdue ? "font-semibold text-rose-600 dark:text-rose-400" : "text-muted-foreground"
                  }`}
                >
                  <Calendar className="h-3 w-3" />
                  {formatDate(project.deadline)}
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 pt-1">
            {canClaim && project.status === "available" && !project.ownerId && (
              <Button
                size="sm"
                variant="lime"
                disabled={claiming}
                onClick={handleClaim}
                className="flex-1"
              >
                <Hand className="h-3.5 w-3.5" />
                {claiming ? "Claiming..." : "Claim Project"}
              </Button>
            )}
            <Link
              href={`${hrefPrefix}/${project.id}`}
              className="inline-flex h-8 flex-1 items-center justify-center gap-1 rounded-md border border-border bg-surface px-3 text-xs font-medium text-foreground hover:bg-muted"
            >
              Open Workspace
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </Card>
    </motion.div>
  );
}

