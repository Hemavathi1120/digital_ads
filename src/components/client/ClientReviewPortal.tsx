"use client";

import React, { useState } from "react";
import {
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  RotateCcw,
} from "lucide-react";
import { DataI2ILogo } from "@/components/brand/DataI2ILogo";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn, formatDateTime, isImageMediaUrl } from "@/lib/utils";
import { ClientReviewBundle } from "@/types/domain";

function isVideoMediaUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  let decoded = url;
  try {
    decoded = decodeURIComponent(url);
  } catch {
    decoded = url;
  }
  return /\.(mp4|webm|mov|m4v)(\?|$|&)/i.test(decoded);
}

export function ClientReviewPortal({
  token,
  initialBundle,
}: {
  token: string;
  initialBundle: ClientReviewBundle;
}) {
  const [bundle, setBundle] = useState<ClientReviewBundle>(initialBundle);
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submittedNotice, setSubmittedNotice] = useState<string | null>(null);

  const isClientApproved =
    bundle.status === "completed" ||
    bundle.status === "client_approved" ||
    bundle.latestClientDecision?.decision === "approved";
  const isChangesRequested =
    bundle.status === "revision_required" &&
    bundle.latestClientDecision?.decision === "revision_required";

  async function submitDecision(decision: "approved" | "revision_required") {
    setErrorMsg(null);
    setSubmittedNotice(null);
    if (decision === "revision_required" && !notes.trim()) {
      setErrorMsg("Please enter the changes you would like us to make.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch(`/api/client-review/${encodeURIComponent(token)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision, notes: notes.trim() }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setErrorMsg(data.error ?? "Unable to submit your response. Please try again.");
        return;
      }

      const refreshed = await fetch(`/api/client-review/${encodeURIComponent(token)}`, {
        cache: "no-store",
      });
      if (refreshed.ok) {
        const nextBundle = (await refreshed.json()) as ClientReviewBundle;
        setBundle(nextBundle);
      }
      setNotes("");
      setSubmittedNotice(
        decision === "approved"
          ? "Thank you! Deliverables approved and marked completed."
          : "Your change request has been sent back to the Art Director."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Subtle Ambient Background */}
      <div
        aria-hidden
        className="pointer-events-none fixed inset-0 bg-[radial-gradient(circle_at_15%_10%,rgba(89,44,229,0.08),transparent_42%),radial-gradient(circle_at_85%_85%,rgba(213,250,115,0.07),transparent_38%)]"
      />

      {/* Minimal Header */}
      <header className="sticky top-0 z-20 border-b border-border/70 bg-surface/85 backdrop-blur-xl dark:bg-[#120E1D]/85">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between gap-4 px-4 sm:px-6">
          <DataI2ILogo />
          <Badge
            variant={
              isClientApproved ? "lime" : isChangesRequested ? "amber" : "indigo"
            }
          >
            {isClientApproved
              ? "Approved"
              : isChangesRequested
              ? "Changes Requested"
              : "Awaiting Your Approval"}
          </Badge>
        </div>
      </header>

      <main className="relative z-10 mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6">
        {/* Brand & Project Header Card */}
        <section className="rounded-3xl border border-border/80 bg-surface/92 p-6 shadow-sm backdrop-blur-xl dark:bg-[#171324]/92">
          <div className="flex flex-wrap items-center gap-4">
            {bundle.brandLogoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={bundle.brandLogoUrl}
                alt={bundle.businessName}
                className="h-14 w-14 shrink-0 rounded-2xl border border-border object-cover"
              />
            ) : (
              <Avatar name={bundle.businessName} size="lg" />
            )}
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Client Approval Review
              </p>
              <h1 className="font-heading text-xl font-bold text-foreground sm:text-2xl">
                {bundle.businessName}
              </h1>
              {bundle.projectTitle !== bundle.businessName && (
                <p className="text-xs text-muted-foreground">{bundle.projectTitle}</p>
              )}
            </div>
          </div>
        </section>

        {/* Approved Deliverables Showcase */}
        <section className="space-y-4">
          {bundle.deliverables.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-border bg-surface/70 p-10 text-center text-xs text-muted-foreground">
              Approved deliverables will appear here shortly.
            </div>
          ) : (
            bundle.deliverables.map((d) => (
              <article
                key={d.id}
                className="space-y-4 rounded-3xl border border-border/80 bg-surface/95 p-5 shadow-sm backdrop-blur-xl sm:p-6 dark:bg-[#171324]/95"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <Badge variant="indigo">v{d.versionNumber}</Badge>
                      <span className="text-[11px] text-muted-foreground">
                        Updated {formatDateTime(d.updatedAt)}
                      </span>
                    </div>
                    <h2 className="mt-1.5 font-heading text-lg font-bold text-foreground">
                      {d.title}
                    </h2>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {d.fileUrl && (
                      <a
                        href={d.fileUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-3.5 py-1.5 text-xs font-semibold text-foreground transition-colors hover:bg-muted"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Download
                      </a>
                    )}
                    {d.externalUrl && (
                      <a
                        href={d.externalUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#3E346F] px-3.5 py-1.5 text-xs font-semibold text-white hover:opacity-90"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        Open Link
                      </a>
                    )}
                  </div>
                </div>

                {/* Video / Image / File Display */}
                {d.fileUrl && isVideoMediaUrl(d.fileUrl) ? (
                  <video
                    src={d.fileUrl}
                    controls
                    playsInline
                    className="max-h-[60vh] w-full rounded-2xl border border-border bg-black"
                  />
                ) : d.fileUrl && isImageMediaUrl(d.fileUrl) ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={d.fileUrl}
                    alt={d.title}
                    className="max-h-[60vh] w-full rounded-2xl border border-border object-contain bg-black/5"
                  />
                ) : d.fileUrl ? (
                  <div className="flex items-center justify-between rounded-2xl border border-border bg-muted/30 p-4 text-xs">
                    <div className="flex items-center gap-2.5">
                      <FileText className="h-5 w-5 text-muted-foreground" />
                      <span className="font-medium text-foreground">
                        Approved Deliverable File (v{d.versionNumber})
                      </span>
                    </div>
                    <a
                      href={d.fileUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="font-semibold text-[#592CE5] hover:underline dark:text-[#EADFFF]"
                    >
                      Open File
                    </a>
                  </div>
                ) : null}

                {(d.notes || d.description) && (
                  <div className="rounded-2xl border border-border/70 bg-muted/30 px-4 py-3 text-xs text-foreground">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Deliverable Details
                    </p>
                    <p className="mt-1 whitespace-pre-wrap leading-relaxed">
                      {d.notes || d.description}
                    </p>
                  </div>
                )}
              </article>
            ))
          )}
        </section>

        {/* Client Approval Action Panel */}
        <section className="rounded-3xl border border-border/80 bg-surface/95 p-6 shadow-sm backdrop-blur-xl dark:bg-[#171324]/95">
          {submittedNotice && (
            <div className="mb-4 rounded-2xl border border-[#95C91A]/50 bg-[#D5FA73]/25 px-4 py-3 text-xs font-semibold text-[#15121F] dark:text-[#D5FA73]">
              {submittedNotice}
            </div>
          )}

          {isClientApproved ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#D5FA73]/30 text-[#15121F] dark:text-[#D5FA73]">
                  <CheckCircle2 className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="font-heading text-sm font-bold text-foreground">
                    Approved &amp; Completed
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    {bundle.latestClientDecision?.createdAt
                      ? `Approved on ${formatDateTime(bundle.latestClientDecision.createdAt)}`
                      : "Final client approval recorded."}
                  </p>
                </div>
              </div>
              {bundle.latestClientDecision?.notes && (
                <p className="rounded-xl border border-border bg-muted/30 px-3 py-2 text-xs text-foreground">
                  &ldquo;{bundle.latestClientDecision.notes}&rdquo;
                </p>
              )}
            </div>
          ) : (
            <div className="space-y-4 text-xs">
              <div>
                <h3 className="font-heading text-base font-bold text-foreground">
                  Your Approval
                </h3>
                <p className="mt-0.5 text-muted-foreground">
                  Review the deliverable above, then approve or share requested edits.
                </p>
              </div>

              {isChangesRequested && bundle.latestClientDecision?.notes && (
                <div className="rounded-2xl border border-amber-400/50 bg-amber-500/10 p-3 text-amber-800 dark:text-amber-200">
                  Previous change request sent:{" "}
                  <strong className="font-semibold">
                    {bundle.latestClientDecision.notes}
                  </strong>
                </div>
              )}

              {errorMsg && (
                <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 font-medium text-rose-600 dark:text-rose-300">
                  {errorMsg}
                </div>
              )}

              <Textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional note when approving, or describe the changes needed..."
              />

              <div className="flex flex-wrap justify-end gap-2.5">
                <Button
                  type="button"
                  variant="outline"
                  disabled={submitting}
                  onClick={() => void submitDecision("revision_required")}
                  className={cn(
                    "border-amber-400/60 text-amber-700 hover:bg-amber-500/10 dark:text-amber-300"
                  )}
                >
                  <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                  Request Changes
                </Button>
                <Button
                  type="button"
                  disabled={submitting}
                  onClick={() => void submitDecision("approved")}
                >
                  <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
                  {submitting ? "Submitting..." : "Approve Deliverables"}
                </Button>
              </div>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
