"use client";

import React, { useMemo } from "react";
import Link from "next/link";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AlertTriangle,
  ArrowUpRight,
  Briefcase,
  CheckCircle2,
  Clock,
  FolderKanban,
  Send,
  Users,
} from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Avatar, ProgressBar } from "@/components/ui/avatar";
import { useWorkspaceSnapshot } from "@/lib/hooks/useWorkspaceSnapshot";
import { formatRelativeTime } from "@/lib/utils";
import {
  DEPARTMENT_META,
  DepartmentKey,
  PROJECT_STATUS_META,
  WorkspaceSnapshot,
} from "@/types/domain";

export function SmeDashboardClient({ initial }: { initial: WorkspaceSnapshot }) {
  const { snapshot, refresh } = useWorkspaceSnapshot(initial);
  const { currentUser, mode, clients, projects, profiles, activityLogs, notifications } = snapshot;
  const [nowTs] = React.useState(() => Date.now());

  const stats = useMemo(() => {
    const active = projects.filter((p) => p.status !== "completed");
    const available = projects.filter((p) => p.status === "available");
    const claimed = projects.filter((p) => p.status === "claimed");
    const inProgress = projects.filter(
      (p) => p.status === "in_progress" || p.status === "revision_required"
    );
    const pendingReviews = projects.filter(
      (p) => p.status === "submitted" || p.status === "art_director_review"
    );
    const clientApprovals = projects.filter(
      (p) => p.status === "internally_approved" || p.status === "sent_to_client"
    );
    const completed = projects.filter((p) => p.status === "completed");
    const overdue = projects.filter(
      (p) => p.deadline && p.status !== "completed" && new Date(p.deadline).getTime() < nowTs
    );
    return {
      totalClients: clients.length,
      active: active.length,
      available: available.length,
      claimed: claimed.length,
      inProgress: inProgress.length,
      pendingReviews: pendingReviews.length,
      clientApprovals: clientApprovals.length,
      completed: completed.length,
      overdue: overdue.length,
    };
  }, [clients, projects, nowTs]);

  const deptChartData = useMemo(() => {
    const keys: DepartmentKey[] = ["content_creator", "web_developer", "marketing"];
    return keys.map((key) => {
      const deptProjects = projects.filter((p) =>
        p.services.some((s) => s.departmentKey === key)
      );
      const avgProgress =
        deptProjects.length > 0
          ? Math.round(
              deptProjects.reduce((sum, p) => sum + p.progress, 0) / deptProjects.length
            )
          : 0;
      return {
        department: DEPARTMENT_META[key].shortLabel,
        projects: deptProjects.length,
        avgProgress,
      };
    });
  }, [projects]);

  const workloadData = useMemo(() => {
    return profiles
      .filter((p) => p.roleKey === "team_member" && p.isActive)
      .map((member) => {
        const owned = projects.filter(
          (proj) => proj.ownerId === member.id && proj.status !== "completed"
        );
        return {
          name: member.fullName.split(" ")[0],
          activeProjects: owned.length,
          avgProgress:
            owned.length > 0
              ? Math.round(owned.reduce((s, p) => s + p.progress, 0) / owned.length)
              : 0,
        };
      });
  }, [profiles, projects]);

  const kpis = [
    { label: "Total Clients", value: stats.totalClients, icon: Briefcase, href: "/sme/clients" },
    { label: "Active Projects", value: stats.active, icon: FolderKanban, href: "/sme/projects" },
    { label: "Available", value: stats.available, icon: Clock, href: "/sme/projects" },
    { label: "Claimed", value: stats.claimed, icon: Users, href: "/sme/projects" },
    { label: "In Progress", value: stats.inProgress, icon: FolderKanban, href: "/sme/projects" },
    { label: "Pending Reviews", value: stats.pendingReviews, icon: Clock, href: "/sme/projects" },
    { label: "Client Approvals", value: stats.clientApprovals, icon: Send, href: "/sme/approvals" },
    { label: "Completed", value: stats.completed, icon: CheckCircle2, href: "/sme/projects" },
    { label: "Overdue", value: stats.overdue, icon: AlertTriangle, href: "/sme/projects", danger: stats.overdue > 0 },
  ];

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
              SME Executive Control Center
            </h1>
            <p className="text-xs text-muted-foreground">
              Real-time agency workload, workflow bottlenecks, approvals &amp; governance.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href="/sme/approvals"
              className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#D5FA73] px-4 text-xs font-semibold text-[#15121F] shadow-sm hover:bg-[#c8f556]"
            >
              Forwarding Queue ({projects.filter((p) => p.status === "internally_approved").length})
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
            <Link
              href="/sme/users"
              className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#3E346F] px-4 text-xs font-medium text-white hover:bg-[#554985]"
            >
              Manage Users
            </Link>
          </div>
        </div>

        {/* KPI Strip */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-9">
          {kpis.map((item) => {
            const Icon = item.icon;
            return (
              <Link key={item.label} href={item.href}>
                <Card
                  className={`p-3.5 hover:border-[#554985]/50 transition-all ${
                    item.danger ? "border-rose-400/70 bg-rose-50/40 dark:bg-rose-950/20" : ""
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-medium text-muted-foreground">
                      {item.label}
                    </span>
                    <Icon
                      className={`h-3.5 w-3.5 ${
                        item.danger ? "text-rose-500" : "text-primary"
                      }`}
                    />
                  </div>
                  <p className="mt-2 font-display text-2xl font-bold">{item.value}</p>
                </Card>
              </Link>
            );
          })}
        </div>

        {/* Charts */}
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Department Performance</CardTitle>
              <CardDescription>
                Project volume and average completion progress by department
              </CardDescription>
            </CardHeader>
            <CardContent className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={deptChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(130,120,160,0.18)" />
                  <XAxis dataKey="department" tick={{ fontSize: 12 }} />
                  <YAxis tick={{ fontSize: 12 }} />
                  <Tooltip
                    contentStyle={{
                      borderRadius: 12,
                      borderColor: "var(--border)",
                      backgroundColor: "var(--surface)",
                    }}
                  />
                  <Bar dataKey="projects" name="Projects" fill="#3E346F" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="avgProgress" name="Avg Progress %" fill="#D5FA73" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Individual Team Workload</CardTitle>
              <CardDescription>
                Active claimed projects and average progress per team member
              </CardDescription>
            </CardHeader>
            <CardContent className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={workloadData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(130,120,160,0.18)" />
                  <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                  <YAxis tick={{ fontSize: 12 }} />
                  <Tooltip
                    contentStyle={{
                      borderRadius: 12,
                      borderColor: "var(--border)",
                      backgroundColor: "var(--surface)",
                    }}
                  />
                  <Bar dataKey="activeProjects" name="Active Projects" fill="#554985" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="avgProgress" name="Avg Progress %" fill="#EADFFF" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        </div>

        {/* Live Workflow Monitoring & Activity */}
        <div className="grid gap-6 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle>Live Workflow Monitoring</CardTitle>
              <CardDescription>
                Owner, current stage, last update &amp; active blockers across all projects
              </CardDescription>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-border text-[11px] uppercase tracking-wider text-muted-foreground">
                    <th className="pb-2.5 pr-3">Project / Client</th>
                    <th className="pb-2.5 pr-3">Owner</th>
                    <th className="pb-2.5 pr-3">Stage</th>
                    <th className="pb-2.5 pr-3">Progress</th>
                    <th className="pb-2.5 pr-3">Blocker / Updated</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {projects.map((p) => {
                    const meta = PROJECT_STATUS_META[p.status];
                    return (
                      <tr key={p.id} className="hover:bg-muted/40">
                        <td className="py-3 pr-3">
                          <Link
                            href={`/projects/${p.id}`}
                            className="font-semibold text-foreground hover:text-primary"
                          >
                            {p.title}
                          </Link>
                          <p className="text-[11px] text-muted-foreground">
                            {p.client?.businessName}
                          </p>
                        </td>
                        <td className="py-3 pr-3">
                          {p.owner ? (
                            <div className="flex items-center gap-2">
                              <Avatar name={p.owner.fullName} size="sm" />
                              <span className="font-medium">{p.owner.fullName}</span>
                            </div>
                          ) : (
                            <span className="italic text-muted-foreground">Unclaimed</span>
                          )}
                        </td>
                        <td className="py-3 pr-3">
                          <Badge variant={meta.tone}>{meta.label}</Badge>
                        </td>
                        <td className="py-3 pr-3 w-32">
                          <div className="flex items-center gap-2">
                            <ProgressBar value={p.progress} lime={p.status === "completed"} />
                            <span className="w-8 text-right font-semibold">{p.progress}%</span>
                          </div>
                        </td>
                        <td className="py-3 pr-3 max-w-[200px]">
                          {p.blockingReason ? (
                            <span className="text-[11px] font-medium text-amber-700 dark:text-amber-300">
                              {p.blockingReason}
                            </span>
                          ) : (
                            <span className="text-[11px] text-muted-foreground">
                              Updated {formatRelativeTime(p.lastActivityAt)}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Live Activity Timeline</CardTitle>
              <CardDescription>Real-time chronological agency audit feed</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 max-h-[420px] overflow-y-auto">
              {activityLogs.slice(0, 14).map((log) => (
                <div
                  key={log.id}
                  className="flex items-start gap-2.5 rounded-xl border border-border/60 bg-muted/35 p-2.5 text-xs"
                >
                  <Avatar name={log.actorName} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-foreground">{log.actorName}</p>
                    <p className="text-[11px] text-muted-foreground">{log.details}</p>
                    <p className="mt-1 text-[10px] text-muted-foreground/80">
                      {formatRelativeTime(log.createdAt)}
                    </p>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      </div>
    </AppShell>
  );
}

