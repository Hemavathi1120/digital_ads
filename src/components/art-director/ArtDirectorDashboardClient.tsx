"use client";

import React from "react";
import Link from "next/link";
import {
  Briefcase,
  CheckSquare,
  FolderKanban,
  Plus,
  RotateCcw,
  Sparkles,
  Users,
} from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Avatar } from "@/components/ui/avatar";
import { ProjectCard } from "@/components/projects/ProjectCard";
import { useWorkspaceSnapshot } from "@/lib/hooks/useWorkspaceSnapshot";
import { formatRelativeTime } from "@/lib/utils";
import { WorkspaceSnapshot } from "@/types/domain";

export function ArtDirectorDashboardClient({ initial }: { initial: WorkspaceSnapshot }) {
  const { snapshot, refresh } = useWorkspaceSnapshot(initial);
  const { currentUser, mode, clients, projects, profiles, activityLogs, notifications } = snapshot;

  const available = projects.filter((p) => p.status === "available");
  const pendingReview = projects.filter(
    (p) => p.status === "submitted" || p.status === "art_director_review"
  );
  const revisions = projects.filter((p) => p.status === "revision_required");
  const active = projects.filter((p) => p.status !== "completed");
  const teamMembers = profiles.filter((p) => p.roleKey === "team_member" && p.isActive);

  return (
    <AppShell
      user={currentUser}
      mode={mode}
      initialNotifications={notifications}
      onRealtimeRefresh={refresh}
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight">
              Art Director Studio Command
            </h1>
            <p className="text-xs text-muted-foreground">
              Client onboarding, creative allocation, quality control &amp; review approvals.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/art-director/clients"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-surface px-3.5 text-xs font-medium hover:bg-muted"
            >
              <Plus className="h-3.5 w-3.5" /> Onboard Client
            </Link>
            <Link
              href="/art-director/projects"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#3E346F] px-4 text-xs font-medium text-white hover:bg-[#554985]"
            >
              <Plus className="h-3.5 w-3.5" /> Create Project
            </Link>
          </div>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          <Link href="/art-director/clients">
            <Card className="p-4 hover:border-[#554985]/50">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Clients</span>
                <Briefcase className="h-4 w-4 text-primary" />
              </div>
              <p className="mt-2 font-display text-2xl font-bold">{clients.length}</p>
            </Card>
          </Link>
          <Link href="/art-director/projects">
            <Card className="p-4 hover:border-[#554985]/50">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Available</span>
                <Sparkles className="h-4 w-4 text-primary" />
              </div>
              <p className="mt-2 font-display text-2xl font-bold">{available.length}</p>
            </Card>
          </Link>
          <Link href="/art-director/projects">
            <Card className="p-4 hover:border-[#554985]/50">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Active</span>
                <FolderKanban className="h-4 w-4 text-primary" />
              </div>
              <p className="mt-2 font-display text-2xl font-bold">{active.length}</p>
            </Card>
          </Link>
          <Link href="/art-director/reviews">
            <Card className="p-4 border-[#3E346F]/30 bg-[#EADFFF]/25 dark:bg-[#3E346F]/25 hover:border-[#554985]/60">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Pending Reviews</span>
                <CheckSquare className="h-4 w-4 text-primary" />
              </div>
              <p className="mt-2 font-display text-2xl font-bold">{pendingReview.length}</p>
            </Card>
          </Link>
          <Link href="/art-director/reviews">
            <Card className="p-4 hover:border-amber-400">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>In Revision</span>
                <RotateCcw className="h-4 w-4 text-amber-500" />
              </div>
              <p className="mt-2 font-display text-2xl font-bold">{revisions.length}</p>
            </Card>
          </Link>
        </div>

        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-semibold">
                Priority Pipeline &amp; Reviews
              </h2>
              <Link
                href="/art-director/reviews"
                className="text-xs font-medium text-primary hover:underline"
              >
                Open Review Centre →
              </Link>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              {projects.slice(0, 4).map((p) => (
                <ProjectCard key={p.id} project={p} canClaim={true} onClaimed={refresh} />
              ))}
            </div>
          </div>

          <div className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Users className="h-4 w-4 text-primary" />
                  Team Capacity
                </CardTitle>
                <CardDescription>Active ownership across team members</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {teamMembers.map((m) => {
                  const count = projects.filter(
                    (p) => p.ownerId === m.id && p.status !== "completed"
                  ).length;
                  return (
                    <div
                      key={m.id}
                      className="flex items-center justify-between rounded-xl border border-border p-2.5 text-xs"
                    >
                      <div className="flex items-center gap-2">
                        <Avatar name={m.fullName} size="sm" />
                        <div>
                          <p className="font-semibold">{m.fullName}</p>
                          <p className="text-[11px] text-muted-foreground">
                            {m.departmentKey?.replace("_", " ")}
                          </p>
                        </div>
                      </div>
                      <Badge variant={count > 2 ? "amber" : "indigo"}>{count} active</Badge>
                    </div>
                  );
                })}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Studio Activity</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2.5 max-h-72 overflow-y-auto">
                {activityLogs.slice(0, 8).map((log) => (
                  <div key={log.id} className="rounded-xl border border-border/60 p-2.5 text-xs">
                    <p className="font-semibold">{log.actorName}</p>
                    <p className="text-[11px] text-muted-foreground">{log.details}</p>
                    <p className="mt-1 text-[10px] text-muted-foreground/80">
                      {formatRelativeTime(log.createdAt)}
                    </p>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </AppShell>
  );
}

