"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2, RotateCcw, ExternalLink, ArrowUpRight } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { useAppContext } from "@/components/providers/AppProviders";
import { useWorkspaceSnapshot } from "@/lib/hooks/useWorkspaceSnapshot";
import { formatRelativeTime } from "@/lib/utils";
import { Deliverable, WorkspaceSnapshot } from "@/types/domain";

export function ArtDirectorReviewsClient({ initial }: { initial: WorkspaceSnapshot }) {
  const { toast } = useAppContext();
  const { snapshot, refresh } = useWorkspaceSnapshot(initial);
  const { currentUser, mode, projects, notifications } = snapshot;

  const [detailsMap, setDetailsMap] = useState<Record<string, Deliverable[]>>({});
  const [feedbackMap, setFeedbackMap] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const reviewQueue = React.useMemo(
    () =>
      projects.filter((p) =>
        ["submitted", "art_director_review", "revision_required"].includes(p.status)
      ),
    [projects]
  );

  useEffect(() => {
    let mounted = true;
    async function load() {
      const entries = await Promise.all(
        reviewQueue.map(async (p) => {
          const res = await fetch(`/api/projects/${p.id}`, { cache: "no-store" });
          if (!res.ok) return [p.id, []] as const;
          const d = (await res.json()) as { deliverables: Deliverable[] };
          return [p.id, d.deliverables] as const;
        })
      );
      if (mounted) setDetailsMap(Object.fromEntries(entries));
    }
    load();
    return () => {
      mounted = false;
    };
  }, [reviewQueue]);

  async function submitReview(
    projectId: string,
    deliverableId: string,
    decision: "approved" | "revision_required"
  ) {
    const feedback = (feedbackMap[deliverableId] ?? "").trim();
    if (decision === "revision_required" && !feedback) {
      toast({
        title: "Feedback Required",
        description: "Please describe what changes are required before returning for revision.",
        variant: "warning",
      });
      return;
    }

    setBusyId(deliverableId);
    try {
      const res = await fetch(`/api/projects/${projectId}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          deliverableId,
          decision,
          feedback: feedback || "Creative quality approved internally.",
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        toast({ title: "Review failed", description: data.error, variant: "error" });
        return;
      }
      toast({
        title: decision === "approved" ? "Internally Approved" : "Revision Requested",
        description:
          decision === "approved"
            ? "SME has been notified to forward to client."
            : "Project owner has been notified with your revision feedback.",
        variant: decision === "approved" ? "success" : "warning",
      });
      await refresh();
    } finally {
      setBusyId(null);
    }
  }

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
            Review Centre &amp; Revision Management
          </h1>
          <p className="text-xs text-muted-foreground">
            Inspect submitted deliverable versions, approve internally for SME forwarding, or request revisions.
          </p>
        </div>

        {reviewQueue.length === 0 ? (
          <Card className="p-8 text-center text-sm text-muted-foreground">
            No deliverables currently awaiting creative review or revision.
          </Card>
        ) : (
          <div className="space-y-4">
            {reviewQueue.map((proj) => {
              const delivs = detailsMap[proj.id] ?? [];
              return (
                <Card key={proj.id}>
                  <CardHeader>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <CardTitle>
                          <Link
                            href={`/projects/${proj.id}`}
                            className="inline-flex items-center gap-1 hover:text-primary"
                          >
                            {proj.title}
                            <ArrowUpRight className="h-4 w-4" />
                          </Link>
                        </CardTitle>
                        <CardDescription>
                          Client: {proj.client?.businessName} · Owner:{" "}
                          {proj.owner?.fullName ?? "Unassigned"}
                        </CardDescription>
                      </div>
                      <Badge
                        variant={proj.status === "revision_required" ? "amber" : "indigo"}
                      >
                        {proj.status.replace(/_/g, " ")}
                      </Badge>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    {delivs.length === 0 ? (
                      <p className="text-xs text-muted-foreground">Loading deliverables...</p>
                    ) : (
                      delivs.map((deliv) => {
                        const latest = deliv.versions[deliv.versions.length - 1];
                        return (
                          <div
                            key={deliv.id}
                            className="rounded-2xl border border-border bg-muted/25 p-4 space-y-3"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <p className="font-display text-sm font-semibold">
                                  {deliv.title}
                                </p>
                                <p className="text-xs text-muted-foreground">
                                  {deliv.versions.length} version(s) · Latest v
                                  {latest?.versionNumber ?? 1} (
                                  {latest ? formatRelativeTime(latest.createdAt) : "—"})
                                </p>
                              </div>
                              <div className="flex items-center gap-2">
                                {latest?.fileUrl && (
                                  <a
                                    href={latest.fileUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-2.5 py-1 text-xs font-medium hover:bg-muted"
                                  >
                                    Preview File <ExternalLink className="h-3 w-3" />
                                  </a>
                                )}
                                {latest?.externalUrl && (
                                  <a
                                    href={latest.externalUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-2.5 py-1 text-xs font-medium hover:bg-muted"
                                  >
                                    Open Link <ExternalLink className="h-3 w-3" />
                                  </a>
                                )}
                              </div>
                            </div>

                            {latest?.notes && (
                              <p className="rounded-xl bg-surface px-3 py-2 text-xs text-muted-foreground border border-border">
                                Submission Notes: {latest.notes}
                              </p>
                            )}

                            {deliv.status === "submitted" && (
                              <div className="space-y-2.5 pt-1">
                                <Textarea
                                  placeholder="Review notes or required revision details..."
                                  value={feedbackMap[deliv.id] ?? ""}
                                  onChange={(e) =>
                                    setFeedbackMap((prev) => ({
                                      ...prev,
                                      [deliv.id]: e.target.value,
                                    }))
                                  }
                                  className="min-h-[68px]"
                                />
                                <div className="flex flex-wrap justify-end gap-2">
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    disabled={busyId === deliv.id}
                                    onClick={() =>
                                      submitReview(proj.id, deliv.id, "revision_required")
                                    }
                                    className="border-amber-400 text-amber-800 hover:bg-amber-50 dark:text-amber-200"
                                  >
                                    <RotateCcw className="h-3.5 w-3.5" />
                                    Request Revision
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="lime"
                                    disabled={busyId === deliv.id}
                                    onClick={() => submitReview(proj.id, deliv.id, "approved")}
                                  >
                                    <CheckCircle2 className="h-3.5 w-3.5" />
                                    Approve &amp; Notify SME
                                  </Button>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>
    </AppShell>
  );
}

