"use client";

import React, { useCallback, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  ExternalLink,
  MessageSquare,
  RotateCcw,
} from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ProgressBar } from "@/components/ui/avatar";
import { ProjectTunnel } from "@/components/tunnel/ProjectTunnel";
import { useAppContext } from "@/components/providers/AppProviders";
import { formatDate, formatRelativeTime } from "@/lib/utils";
import {
  NotificationItem,
  PROJECT_STATUS_META,
  Profile,
  ProjectDetailSnapshot,
} from "@/types/domain";

interface Props {
  initialDetail: ProjectDetailSnapshot;
  currentUser: Profile;
  notifications: NotificationItem[];
  mode: "supabase" | "preview";
}

export function ClientProjectDetailClient({
  initialDetail,
  currentUser,
  notifications,
  mode,
}: Props) {
  const { toast } = useAppContext();
  const [detail, setDetail] = useState<ProjectDetailSnapshot>(initialDetail);
  const [notes, setNotes] = useState("");
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);

  const { project } = detail;

  const refresh = useCallback(async () => {
    const res = await fetch(`/api/projects/${project.id}`, { cache: "no-store" });
    if (res.ok) {
      const next = (await res.json()) as ProjectDetailSnapshot;
      setDetail(next);
    }
  }, [project.id]);

  async function handleClientDecision(
    deliverableId: string,
    decision: "approved" | "revision_required"
  ) {
    if (decision === "revision_required" && !notes.trim()) {
      toast({
        title: "Feedback Required",
        description: "Please describe the adjustments you would like.",
        variant: "warning",
      });
      return;
    }

    setBusy(true);
    try {
      const res = await fetch(`/api/projects/${project.id}/client-approval`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          deliverableId,
          decision,
          notes: notes.trim() || "Approved by client.",
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        toast({ title: "Action failed", description: data.error, variant: "error" });
        return;
      }
      setNotes("");
      toast({
        title: decision === "approved" ? "Project Approved & Completed" : "Revision Requested",
        description:
          decision === "approved"
            ? "Thank you! The project is now finalized."
            : "Your feedback has been routed to the agency team.",
        variant: decision === "approved" ? "success" : "warning",
      });
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  async function sendClientComment(e: React.FormEvent) {
    e.preventDefault();
    if (!comment.trim()) return;
    const res = await fetch(`/api/projects/${project.id}/comments`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ body: comment, isInternal: false }),
    });
    if (res.ok) {
      setComment("");
      toast({ title: "Message sent", variant: "success" });
      await refresh();
    }
  }

  const meta = PROJECT_STATUS_META[project.status];

  return (
    <AppShell
      user={currentUser}
      mode={mode}
      initialNotifications={notifications}
      onRealtimeRefresh={refresh}
    >
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="rounded-2xl border border-border bg-surface p-5 space-y-4">
          <Link
            href="/client"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to My Projects
          </Link>

          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-display text-2xl font-bold">{project.title}</h1>
                <Badge variant={meta.tone}>{meta.label}</Badge>
              </div>
              <p className="text-xs text-muted-foreground">
                Target Delivery: <strong>{formatDate(project.deadline)}</strong>
              </p>
            </div>
            <div className="w-40 space-y-1">
              <div className="flex justify-between text-xs">
                <span className="text-muted-foreground">Progress</span>
                <span className="font-bold">{project.progress}%</span>
              </div>
              <ProgressBar value={project.progress} lime={project.status === "completed"} />
            </div>
          </div>

          <div className="rounded-xl bg-muted/50 p-3.5 text-xs">
            <p className="font-semibold text-foreground">Submitted Requirements</p>
            <p className="mt-1 leading-relaxed text-muted-foreground">
              {project.requirements || project.description}
            </p>
          </div>
        </div>

        {/* Client-Safe Progress Timeline */}
        <ProjectTunnel detail={detail} profiles={[]} isClientView={true} />

        {/* Approved & Forwarded Deliverables */}
        <Card>
          <CardHeader>
            <CardTitle>Deliverables for Review &amp; Download</CardTitle>
            <CardDescription>
              Only agency-approved deliverables forwarded to you appear here.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {detail.deliverables.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                Deliverables are currently in production and quality review. You will be notified as soon as they are ready for your sign-off.
              </p>
            ) : (
              detail.deliverables.map((deliv) => {
                const latest = deliv.versions[deliv.versions.length - 1];
                const awaitingClient = deliv.status === "sent_to_client";
                return (
                  <div
                    key={deliv.id}
                    className="rounded-2xl border border-border bg-muted/25 p-4 space-y-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h3 className="font-display text-base font-semibold">{deliv.title}</h3>
                        <p className="text-xs text-muted-foreground">{deliv.description}</p>
                        {latest?.notes && (
                          <p className="mt-1.5 text-xs text-foreground">{latest.notes}</p>
                        )}
                      </div>
                      <Badge variant={deliv.status === "client_approved" ? "lime" : "indigo"}>
                        {deliv.status === "client_approved" ? "Approved" : "Ready for Sign-off"}
                      </Badge>
                    </div>

                    {latest?.fileUrl && (
                      <div className="overflow-hidden rounded-xl border border-border bg-surface p-3">
                        <img
                          src={latest.fileUrl}
                          alt={deliv.title}
                          className="max-h-72 w-full rounded-lg object-contain"
                        />
                      </div>
                    )}

                    <div className="flex flex-wrap gap-2">
                      {latest?.fileUrl && (
                        <a
                          href={latest.fileUrl}
                          download={`${deliv.title}-v${latest.versionNumber}`}
                          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-surface px-3.5 text-xs font-medium hover:bg-muted"
                        >
                          <Download className="h-3.5 w-3.5" /> Download Approved File
                        </a>
                      )}
                      {latest?.externalUrl && (
                        <a
                          href={latest.externalUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-surface px-3.5 text-xs font-medium hover:bg-muted"
                        >
                          Open Preview <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      )}
                    </div>

                    {awaitingClient && (
                      <div className="space-y-3 border-t border-border pt-3">
                        <Textarea
                          placeholder="Add approval remarks or describe any changes you'd like..."
                          value={notes}
                          onChange={(e) => setNotes(e.target.value)}
                          className="min-h-[72px]"
                        />
                        <div className="flex flex-wrap justify-end gap-2">
                          <Button
                            variant="outline"
                            disabled={busy}
                            onClick={() => handleClientDecision(deliv.id, "revision_required")}
                          >
                            <RotateCcw className="h-4 w-4" /> Request Changes
                          </Button>
                          <Button
                            variant="lime"
                            disabled={busy}
                            onClick={() => handleClientDecision(deliv.id, "approved")}
                          >
                            <CheckCircle2 className="h-4 w-4" /> Final Approve Project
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

        {/* Client-Visible Reports & Assets */}
        {(detail.reports.length > 0 || detail.assets.length > 0) && (
          <div className="grid gap-4 md:grid-cols-2">
            {detail.reports.map((rep) => (
              <Card key={rep.id} className="p-4 space-y-2.5">
                <p className="font-display text-sm font-semibold">{rep.title}</p>
                <p className="text-xs text-muted-foreground">{rep.platform}</p>
                <div className="grid grid-cols-2 gap-2">
                  {Object.entries(rep.metrics).map(([k, v]) => (
                    <div key={k} className="rounded-lg bg-muted/60 p-2">
                      <p className="text-[10px] uppercase text-muted-foreground">{k}</p>
                      <p className="font-display text-sm font-bold">{String(v)}</p>
                    </div>
                  ))}
                </div>
                <p className="text-xs text-muted-foreground">{rep.summary}</p>
              </Card>
            ))}
          </div>
        )}

        {/* Client-Safe Feedback Thread */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <MessageSquare className="h-4 w-4 text-primary" /> Messages &amp; Feedback
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {detail.comments.map((c) => (
              <div key={c.id} className="rounded-xl border border-border p-3 text-xs">
                <p className="text-[11px] text-muted-foreground">
                  {formatRelativeTime(c.createdAt)}
                </p>
                <p className="mt-1 text-foreground">{c.body}</p>
              </div>
            ))}
            <form onSubmit={sendClientComment} className="flex gap-2 pt-2">
              <Textarea
                placeholder="Send feedback or a note to your agency contact..."
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                className="min-h-[44px]"
              />
              <Button type="submit" className="shrink-0 self-end">
                Send
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}

