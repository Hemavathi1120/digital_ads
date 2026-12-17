"use client";

import React, { useMemo, useState } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ProjectCard } from "@/components/projects/ProjectCard";
import { useWorkspaceSnapshot } from "@/lib/hooks/useWorkspaceSnapshot";
import { DEPARTMENT_META, WorkspaceSnapshot } from "@/types/domain";

export function TeamWorkspaceClient({ initial }: { initial: WorkspaceSnapshot }) {
  const { snapshot, refresh } = useWorkspaceSnapshot(initial);
  const { currentUser, mode, clients, projects, notifications } = snapshot;

  const [selectedClient, setSelectedClient] = useState<string>("all");

  const filteredByClient = useMemo(() => {
    if (selectedClient === "all") return projects;
    return projects.filter((p) => p.clientId === selectedClient);
  }, [projects, selectedClient]);

  const buckets = useMemo(() => {
    return {
      available: filteredByClient.filter((p) => p.status === "available"),
      my: filteredByClient.filter(
        (p) => p.ownerId === currentUser.id || p.collaboratorIds.includes(currentUser.id)
      ),
      team: filteredByClient,
      inProgress: filteredByClient.filter(
        (p) => p.status === "claimed" || p.status === "in_progress"
      ),
      underReview: filteredByClient.filter((p) =>
        ["submitted", "art_director_review", "internally_approved", "sent_to_client"].includes(
          p.status
        )
      ),
      revision: filteredByClient.filter((p) => p.status === "revision_required"),
      completed: filteredByClient.filter((p) => p.status === "completed"),
    };
  }, [filteredByClient, currentUser.id]);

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
            <div className="flex items-center gap-2">
              <h1 className="font-display text-2xl font-bold tracking-tight">
                Team Project Marketplace
              </h1>
              {currentUser.departmentKey && (
                <Badge variant="indigo">
                  {DEPARTMENT_META[currentUser.departmentKey].label}
                </Badge>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              Claim open projects across your authorized clients. Cross-department claiming is enabled when authorized.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <Select
              value={selectedClient}
              onChange={(e) => setSelectedClient(e.target.value)}
              className="w-52"
              aria-label="Filter by authorized client"
            >
              <option value="all">All Authorized Clients ({clients.length})</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.businessName}
                </option>
              ))}
            </Select>
          </div>
        </div>

        {/* Summary KPIs */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Card className="p-4 border-[#b4df47]/60 bg-[#D5FA73]/12">
            <p className="text-[11px] font-medium text-muted-foreground">Available to Claim</p>
            <p className="mt-1 font-display text-2xl font-bold">{buckets.available.length}</p>
          </Card>
          <Card className="p-4">
            <p className="text-[11px] font-medium text-muted-foreground">My Active Projects</p>
            <p className="mt-1 font-display text-2xl font-bold">
              {buckets.my.filter((p) => p.status !== "completed").length}
            </p>
          </Card>
          <Card className="p-4">
            <p className="text-[11px] font-medium text-muted-foreground">Under Review</p>
            <p className="mt-1 font-display text-2xl font-bold">{buckets.underReview.length}</p>
          </Card>
          <Card
            className={`p-4 ${
              buckets.revision.length > 0
                ? "border-amber-400/70 bg-amber-50/60 dark:bg-amber-950/25"
                : ""
            }`}
          >
            <p className="text-[11px] font-medium text-muted-foreground">Revision Required</p>
            <p className="mt-1 font-display text-2xl font-bold">{buckets.revision.length}</p>
          </Card>
        </div>

        <Tabs defaultValue="available">
          <TabsList>
            <TabsTrigger value="available">Available ({buckets.available.length})</TabsTrigger>
            <TabsTrigger value="my">My Projects ({buckets.my.length})</TabsTrigger>
            <TabsTrigger value="team">Team Projects ({buckets.team.length})</TabsTrigger>
            <TabsTrigger value="in_progress">In Progress ({buckets.inProgress.length})</TabsTrigger>
            <TabsTrigger value="review">Under Review ({buckets.underReview.length})</TabsTrigger>
            <TabsTrigger value="revision">Revision Required ({buckets.revision.length})</TabsTrigger>
            <TabsTrigger value="completed">Completed ({buckets.completed.length})</TabsTrigger>
          </TabsList>

          {(
            [
              ["available", buckets.available, true],
              ["my", buckets.my, false],
              ["team", buckets.team, true],
              ["in_progress", buckets.inProgress, false],
              ["review", buckets.underReview, false],
              ["revision", buckets.revision, false],
              ["completed", buckets.completed, false],
            ] as const
          ).map(([key, list, allowClaim]) => (
            <TabsContent key={key} value={key}>
              {list.length === 0 ? (
                <Card className="p-8 text-center text-xs text-muted-foreground">
                  No projects in this view.
                </Card>
              ) : (
                <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                  {list.map((proj) => (
                    <ProjectCard
                      key={proj.id}
                      project={proj}
                      canClaim={allowClaim}
                      onClaimed={refresh}
                    />
                  ))}
                </div>
              )}
            </TabsContent>
          ))}
        </Tabs>
      </div>
    </AppShell>
  );
}

