"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Send, CheckCircle2, ArrowUpRight, Clock } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { useAppContext } from "@/components/providers/AppProviders";
import { useWorkspaceSnapshot } from "@/lib/hooks/useWorkspaceSnapshot";
import { formatRelativeTime } from "@/lib/utils";
import { Deliverable, PROJECT_STATUS_META, WorkspaceSnapshot } from "@/types/domain";

export function SmeApprovalsClient({ initial }: { initial: WorkspaceSnapshot }) {
  const { toast } = useAppContext();
  const { snapshot, refresh } = useWorkspaceSnapshot(initial);
  const { currentUser, mode, projects, notifications } = snapshot;

  const [deliverablesByProject, setDeliverablesByProject] = useState<
    Record<string, Deliverable[]>
  >({});
  const [notesByDeliverable, setNotesByDeliverable] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const relevantProjects = React.useMemo(
    () =>
      projects.filter((p) =>
        ["internally_approved", "sent_to_client", "completed"].includes(p.status)
      ),
    [projects]
  );

  useEffect(() => {
    let active = true;
    async function loadDeliverables() {
      const entries = await Promise.all(
        relevantProjects.map(async (p) => {
          const res = await fetch(`/api/projects/${p.id}`, { cache: "no-store" });
          if (!res.ok) return [p.id, []] as const;
          const d = (await res.json()) as { deliverables: Deliverable[] };
          return [p.id, d.deliverables] as const;
        })
      );
      if (active) {
        setDeliverablesByProject(Object.fromEntries(entries));
      }
    }
    loadDeliverables();
    return () => {
      active = false;
    };
  }, [relevantProjects]);

  async function handleForward(projectId: string, deliverableId: string) {
    setBusyId(deliverableId);
    try {
      const res = await fetch(`/api/projects/${projectId}/forward`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          deliverableId,
          notes: notesByDeliverable[deliverableId] || "Forwarded by SME Administrator.",
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        toast({ title: "Forward failed", description: data.error, variant: "error" });
        return;
      }
      toast({
        title: "Forwarded to Client",
        description: "Client has been notified for final approval.",
        variant: "success",
      });
      await refresh();
    } finally {
      setBusyId(null);
    }
  }

  const readyToForward = projects.filter((p) => p.status === "internally_approved");
  const awaitingClient = projects.filter((p) => p.status === "sent_to_client");
  const completed = projects.filter((p) => p.status === "completed");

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
            Approval Tracking &amp; Client Forwarding
          </h1>
          <p className="text-xs text-muted-foreground">
            Deliverables approved by the Art Director appear here for immediate forwarding to clients.
          </p>
        </div>

        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle>Ready to Forward ({readyToForward.length})</CardTitle>
                <CardDescription>
                  Internally approved deliverables awaiting SME forwarding (no extra creative review required).
                </CardDescription>
              </div>
              <Badge variant="lime">Action Required</Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {readyToForward.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                No internally approved deliverables waiting to be forwarded.
              </p>
            ) : (
              readyToForward.map((proj) => {
                const delivs = (deliverablesByProject[proj.id] ?? []).filter(
                  (d) => d.status === "internally_approved"
                );
                return (
                  <div
                    key={proj.id}
                    className="rounded-2xl border border-border bg-muted/30 p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <Link
                          href={`/projects/${proj.id}`}
                          className="font-display text-sm font-semibold hover:text-primary inline-flex items-center gap-1"
                        >
                          {proj.title}
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        </Link>
                        <p className="text-xs text-muted-foreground">
                          Client: <strong>{proj.client?.businessName}</strong> · Owner:{" "}
                          {proj.owner?.fullName}
                        </p>
                      </div>
                      <Badge variant="lime">Internally Approved</Badge>
                    </div>

                    {delivs.map((deliv) => (
                      <div
                        key={deliv.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface p-3"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-semibold">{deliv.title}</p>
                          <p className="text-[11px] text-muted-foreground">
                            {deliv.versions.length} version(s) · Updated{" "}
                            {formatRelativeTime(deliv.updatedAt)}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Input
                            placeholder="Optional forwarding note..."
                            value={notesByDeliverable[deliv.id] ?? ""}
                            onChange={(e) =>
                              setNotesByDeliverable((prev) => ({
                                ...prev,
                                [deliv.id]: e.target.value,
                              }))
                            }
                            className="h-8 w-56 text-xs"
                          />
                          <Button
                            size="sm"
                            variant="lime"
                            disabled={busyId === deliv.id}
                            onClick={() => handleForward(proj.id, deliv.id)}
                          >
                            <Send className="h-3.5 w-3.5" />
                            {busyId === deliv.id ? "Forwarding..." : "Forward to Client"}
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>

        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Awaiting Client Approval ({awaitingClient.length})</CardTitle>
              <CardDescription>Forwarded deliverables currently in client review</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {awaitingClient.length === 0 ? (
                <p className="text-xs text-muted-foreground">None awaiting client sign-off.</p>
              ) : (
                awaitingClient.map((p) => (
                  <Link
                    key={p.id}
                    href={`/projects/${p.id}`}
                    className="flex items-center justify-between rounded-xl border border-border p-3 text-xs hover:bg-muted/40"
                  >
                    <div>
                      <p className="font-semibold">{p.title}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {p.client?.businessName} · Updated {formatRelativeTime(p.lastActivityAt)}
                      </p>
                    </div>
                    <Badge variant={PROJECT_STATUS_META[p.status].tone}>
                      <Clock className="h-3 w-3" /> Sent to Client
                    </Badge>
                  </Link>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Client Approved &amp; Completed ({completed.length})</CardTitle>
              <CardDescription>Finalized deliveries signed off by clients</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {completed.length === 0 ? (
                <p className="text-xs text-muted-foreground">No finalized approvals yet.</p>
              ) : (
                completed.map((p) => (
                  <Link
                    key={p.id}
                    href={`/projects/${p.id}`}
                    className="flex items-center justify-between rounded-xl border border-border p-3 text-xs hover:bg-muted/40"
                  >
                    <div>
                      <p className="font-semibold">{p.title}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {p.client?.businessName} · Owner: {p.owner?.fullName}
                      </p>
                    </div>
                    <Badge variant="lime">
                      <CheckCircle2 className="h-3 w-3" /> Completed
                    </Badge>
                  </Link>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </AppShell>
  );
}

