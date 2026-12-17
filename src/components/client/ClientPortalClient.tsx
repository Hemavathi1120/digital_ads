"use client";

import React from "react";
import Link from "next/link";
import { ArrowUpRight, CheckCircle2, Clock } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Avatar, ProgressBar } from "@/components/ui/avatar";
import { useWorkspaceSnapshot } from "@/lib/hooks/useWorkspaceSnapshot";
import { formatDate } from "@/lib/utils";
import { PROJECT_STATUS_META, WorkspaceSnapshot } from "@/types/domain";

export function ClientPortalClient({ initial }: { initial: WorkspaceSnapshot }) {
  const { snapshot, refresh } = useWorkspaceSnapshot(initial);
  const { currentUser, mode, clients, projects, notifications } = snapshot;

  const clientProfile = clients[0];

  return (
    <AppShell
      user={currentUser}
      mode={mode}
      initialNotifications={notifications}
      onRealtimeRefresh={refresh}
    >
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border bg-surface p-5">
          <div className="flex items-center gap-3.5">
            <Avatar
              name={clientProfile?.businessName ?? currentUser.fullName}
              src={clientProfile?.logoUrl}
              size="lg"
            />
            <div>
              <h1 className="font-display text-xl font-bold sm:text-2xl">
                {clientProfile?.businessName ?? "Client Portal"}
              </h1>
              <p className="text-xs text-muted-foreground">
                Welcome, {currentUser.fullName} · Review progress, approved deliverables &amp; sign-off.
              </p>
            </div>
          </div>
          <Badge variant="indigo">{projects.length} Project(s)</Badge>
        </div>

        {projects.length === 0 ? (
          <Card className="p-8 text-center text-sm text-muted-foreground">
            No active projects assigned to your account yet.
          </Card>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {projects.map((p) => {
              const meta = PROJECT_STATUS_META[p.status];
              const awaitingSignOff = p.status === "sent_to_client";
              return (
                <Link key={p.id} href={`/client/projects/${p.id}`}>
                  <Card
                    className={`h-full p-5 space-y-4 transition-all hover:shadow-md ${
                      awaitingSignOff
                        ? "border-[#3E346F] ring-1 ring-[#3E346F]/25"
                        : "hover:border-[#554985]/45"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h2 className="font-display text-base font-semibold">{p.title}</h2>
                        <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                          {p.requirements || p.description}
                        </p>
                      </div>
                      <Badge variant={meta.tone}>
                        {awaitingSignOff ? "Action Needed" : meta.label}
                      </Badge>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex justify-between text-xs">
                        <span className="text-muted-foreground">Progress</span>
                        <span className="font-semibold">{p.progress}%</span>
                      </div>
                      <ProgressBar value={p.progress} lime={p.status === "completed"} />
                    </div>

                    <div className="flex items-center justify-between border-t border-border pt-3 text-xs text-muted-foreground">
                      <span className="inline-flex items-center gap-1">
                        {p.status === "completed" ? (
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                        ) : (
                          <Clock className="h-3.5 w-3.5" />
                        )}
                        {p.deadline ? `Target ${formatDate(p.deadline)}` : "Ongoing"}
                      </span>
                      <span className="inline-flex items-center gap-1 font-medium text-primary">
                        Open <ArrowUpRight className="h-3.5 w-3.5" />
                      </span>
                    </div>
                  </Card>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </AppShell>
  );
}

