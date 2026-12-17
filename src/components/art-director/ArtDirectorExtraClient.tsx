"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ExternalLink } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Avatar, ProgressBar } from "@/components/ui/avatar";
import { useWorkspaceSnapshot } from "@/lib/hooks/useWorkspaceSnapshot";
import { AssetItem, DEPARTMENT_META, WorkspaceSnapshot } from "@/types/domain";

export function ArtDirectorTeamView({ initial }: { initial: WorkspaceSnapshot }) {
  const { snapshot, refresh } = useWorkspaceSnapshot(initial);
  const { currentUser, mode, profiles, projects, clients, notifications } = snapshot;

  const team = profiles.filter((p) => p.roleKey === "team_member" && p.isActive);

  return (
    <AppShell
      user={currentUser}
      mode={mode}
      initialNotifications={notifications}
      onRealtimeRefresh={refresh}
    >
      <div className="space-y-6">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">Team Overview</h1>
          <p className="text-xs text-muted-foreground">
            Active creatives, developers, and marketers with assigned clients and live workload.
          </p>
        </div>

        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {team.map((m) => {
            const owned = projects.filter((p) => p.ownerId === m.id);
            const activeCount = owned.filter((p) => p.status !== "completed").length;
            const authorizedClients = clients.filter((c) => c.assignedMemberIds.includes(m.id));
            return (
              <Card key={m.id} className="p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <Avatar name={m.fullName} size="lg" />
                    <div>
                      <p className="font-display text-sm font-semibold">{m.fullName}</p>
                      <p className="text-xs text-muted-foreground">{m.email}</p>
                    </div>
                  </div>
                  {m.departmentKey && (
                    <Badge variant="indigo">{DEPARTMENT_META[m.departmentKey].shortLabel}</Badge>
                  )}
                </div>

                <div className="space-y-1.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Active Projects</span>
                    <strong>{activeCount}</strong>
                  </div>
                  <ProgressBar value={Math.min(100, activeCount * 33)} />
                </div>

                <div className="space-y-1 border-t border-border pt-3 text-xs">
                  <p className="text-[11px] font-medium text-muted-foreground">
                    Authorized Clients ({authorizedClients.length})
                  </p>
                  <div className="flex flex-wrap gap-1">
                    {authorizedClients.map((c) => (
                      <Badge key={c.id} variant="neutral">
                        {c.businessName}
                      </Badge>
                    ))}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      </div>
    </AppShell>
  );
}

export function ArtDirectorAssetsView({ initial }: { initial: WorkspaceSnapshot }) {
  const { snapshot, refresh } = useWorkspaceSnapshot(initial);
  const { currentUser, mode, projects, notifications } = snapshot;
  const [assets, setAssets] = useState<Array<AssetItem & { projectTitle: string }>>([]);

  useEffect(() => {
    let mounted = true;
    async function load() {
      const results = await Promise.all(
        projects.map(async (p) => {
          const res = await fetch(`/api/projects/${p.id}`, { cache: "no-store" });
          if (!res.ok) return [];
          const d = (await res.json()) as { assets: AssetItem[] };
          return d.assets.map((a) => ({ ...a, projectTitle: p.title }));
        })
      );
      if (mounted) setAssets(results.flat());
    }
    load();
    return () => {
      mounted = false;
    };
  }, [projects]);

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
            Studio Asset Library
          </h1>
          <p className="text-xs text-muted-foreground">
            Connected files, creative previews, repositories, and deployments across all projects.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {assets.map((a) => (
            <Card key={a.id} className="p-4 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <p className="font-display text-sm font-semibold">{a.title}</p>
                <Badge variant="indigo">{a.category}</Badge>
              </div>
              {a.fileUrl && a.mimeType?.startsWith("image/") && (
                <img
                  src={a.fileUrl}
                  alt={a.title}
                  className="h-36 w-full rounded-xl border border-border object-cover"
                />
              )}
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <Link href={`/projects/${a.projectId}`} className="hover:text-primary underline">
                  {a.projectTitle}
                </Link>
                {(a.externalUrl || a.fileUrl) && (
                  <a
                    href={a.externalUrl || a.fileUrl || "#"}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-primary font-medium"
                  >
                    Open <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
            </Card>
          ))}
        </div>
      </div>
    </AppShell>
  );
}

