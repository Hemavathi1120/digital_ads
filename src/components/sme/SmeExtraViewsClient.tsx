"use client";

import React, { useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AppShell } from "@/components/layout/AppShell";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Avatar } from "@/components/ui/avatar";
import { ProjectCard } from "@/components/projects/ProjectCard";
import { Input } from "@/components/ui/input";
import { useWorkspaceSnapshot } from "@/lib/hooks/useWorkspaceSnapshot";
import { formatRelativeTime } from "@/lib/utils";
import { DEPARTMENT_META, DepartmentKey, WorkspaceSnapshot } from "@/types/domain";

export function SmeClientsView({ initial }: { initial: WorkspaceSnapshot }) {
  const { snapshot, refresh } = useWorkspaceSnapshot(initial);
  const { currentUser, mode, clients, projects, profiles, notifications } = snapshot;

  return (
    <AppShell
      user={currentUser}
      mode={mode}
      initialNotifications={notifications}
      onRealtimeRefresh={refresh}
    >
      <div className="space-y-6">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">All Clients</h1>
          <p className="text-xs text-muted-foreground">
            Active client accounts, assigned team members, and project counts.
          </p>
        </div>

        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {clients.map((client) => {
            const clientProjects = projects.filter((p) => p.clientId === client.id);
            const members = profiles.filter((u) => client.assignedMemberIds.includes(u.id));
            return (
              <Card key={client.id} className="p-5 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <Avatar name={client.businessName} src={client.logoUrl} size="lg" />
                    <div>
                      <h3 className="font-display text-base font-semibold">
                        {client.businessName}
                      </h3>
                      <p className="text-xs text-muted-foreground">{client.contactPerson}</p>
                    </div>
                  </div>
                  <Badge variant={client.isActive ? "lime" : "neutral"}>
                    {clientProjects.length} projects
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground line-clamp-3">
                  {client.requirements}
                </p>
                <div className="space-y-1 border-t border-border pt-3 text-[11px] text-muted-foreground">
                  <p>{client.email}</p>
                  <p>{client.phone}</p>
                  {client.website && <p className="truncate text-primary">{client.website}</p>}
                </div>
                <div className="flex flex-wrap gap-1 pt-1">
                  {members.map((m) => (
                    <Badge key={m.id} variant="indigo">
                      {m.fullName.split(" ")[0]}
                    </Badge>
                  ))}
                </div>
              </Card>
            );
          })}
        </div>
      </div>
    </AppShell>
  );
}

export function SmeProjectsView({ initial }: { initial: WorkspaceSnapshot }) {
  const { snapshot, refresh } = useWorkspaceSnapshot(initial);
  const { currentUser, mode, projects, notifications } = snapshot;
  const [filter, setFilter] = useState("");

  const filtered = projects.filter(
    (p) =>
      !filter.trim() ||
      p.title.toLowerCase().includes(filter.toLowerCase()) ||
      (p.client?.businessName.toLowerCase().includes(filter.toLowerCase()) ?? false)
  );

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
            <h1 className="font-display text-2xl font-bold tracking-tight">All Projects</h1>
            <p className="text-xs text-muted-foreground">
              Agency-wide portfolio across every workflow stage.
            </p>
          </div>
          <Input
            placeholder="Filter by title or client..."
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            className="w-64"
          />
        </div>

        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((p) => (
            <ProjectCard key={p.id} project={p} canClaim={false} onClaimed={refresh} />
          ))}
        </div>
      </div>
    </AppShell>
  );
}

export function SmeReportsView({ initial }: { initial: WorkspaceSnapshot }) {
  const { snapshot, refresh } = useWorkspaceSnapshot(initial);
  const { currentUser, mode, projects, profiles, services, notifications } = snapshot;

  const stageSeries = useMemo(() => {
    const stages = [
      { key: "available", label: "Available" },
      { key: "claimed", label: "Claimed" },
      { key: "in_progress", label: "In Progress" },
      { key: "art_director_review", label: "AD Review" },
      { key: "revision_required", label: "Revision" },
      { key: "internally_approved", label: "Approved" },
      { key: "sent_to_client", label: "At Client" },
      { key: "completed", label: "Completed" },
    ];
    return stages.map((s) => ({
      stage: s.label,
      count: projects.filter((p) => p.status === s.key).length,
    }));
  }, [projects]);

  const deptBreakdown = (["content_creator", "web_developer", "marketing"] as DepartmentKey[]).map(
    (deptKey) => {
      const deptServices = services.filter((s) => s.departmentKey === deptKey && s.isEnabled);
      const deptProjects = projects.filter((p) =>
        p.services.some((s) => s.departmentKey === deptKey)
      );
      const teamCount = profiles.filter(
        (u) => u.roleKey === "team_member" && u.departmentKey === deptKey && u.isActive
      ).length;
      return {
        deptKey,
        label: DEPARTMENT_META[deptKey].label,
        enabledServices: deptServices.length,
        activeProjects: deptProjects.filter((p) => p.status !== "completed").length,
        completedProjects: deptProjects.filter((p) => p.status === "completed").length,
        teamCount,
      };
    }
  );

  return (
    <AppShell
      user={currentUser}
      mode={mode}
      initialNotifications={notifications}
      onRealtimeRefresh={refresh}
    >
      <div className="space-y-6">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">
            Reports &amp; Agency Analytics
          </h1>
          <p className="text-xs text-muted-foreground">
            Live pipeline distribution and departmental throughput derived from database state.
          </p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Pipeline Stage Distribution</CardTitle>
            <CardDescription>Live project counts across every lifecycle stage</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={stageSeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(130,120,160,0.18)" />
                <XAxis dataKey="stage" tick={{ fontSize: 12 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                <Tooltip
                  contentStyle={{
                    borderRadius: 12,
                    borderColor: "var(--border)",
                    backgroundColor: "var(--surface)",
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="count"
                  stroke="#3E346F"
                  fill="#EADFFF"
                  strokeWidth={2.5}
                />
              </AreaChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <div className="grid gap-4 md:grid-cols-3">
          {deptBreakdown.map((d) => (
            <Card key={d.deptKey} className="p-5 space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-base font-semibold">{d.label}</h3>
                <Badge variant="indigo">{d.teamCount} members</Badge>
              </div>
              <div className="grid grid-cols-3 gap-2 pt-2 text-xs">
                <div className="rounded-xl bg-muted/60 p-2.5">
                  <p className="text-[10px] text-muted-foreground">Services</p>
                  <p className="font-display text-lg font-bold">{d.enabledServices}</p>
                </div>
                <div className="rounded-xl bg-muted/60 p-2.5">
                  <p className="text-[10px] text-muted-foreground">Active</p>
                  <p className="font-display text-lg font-bold">{d.activeProjects}</p>
                </div>
                <div className="rounded-xl bg-[#D5FA73]/25 p-2.5">
                  <p className="text-[10px] text-muted-foreground">Done</p>
                  <p className="font-display text-lg font-bold">{d.completedProjects}</p>
                </div>
              </div>
            </Card>
          ))}
        </div>
      </div>
    </AppShell>
  );
}

export function SmeActivityView({ initial }: { initial: WorkspaceSnapshot }) {
  const { snapshot, refresh } = useWorkspaceSnapshot(initial);
  const { currentUser, mode, activityLogs, notifications } = snapshot;

  return (
    <AppShell
      user={currentUser}
      mode={mode}
      initialNotifications={notifications}
      onRealtimeRefresh={refresh}
    >
      <div className="space-y-6">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">Activity History</h1>
          <p className="text-xs text-muted-foreground">
            Complete chronological audit trail of agency operations.
          </p>
        </div>

        <Card>
          <CardContent className="divide-y divide-border p-5">
            {activityLogs.map((log) => (
              <div key={log.id} className="flex items-start justify-between gap-4 py-3 text-xs">
                <div className="flex items-start gap-3">
                  <Avatar name={log.actorName} size="sm" />
                  <div>
                    <p className="font-semibold text-foreground">{log.actorName}</p>
                    <p className="text-muted-foreground">{log.details}</p>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <Badge variant="neutral">{log.action.replace(/_/g, " ")}</Badge>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    {formatRelativeTime(log.createdAt)}
                  </p>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}

