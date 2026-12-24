"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FileText,
  Film,
  Image as ImageIcon,
  Layers,
  Maximize2,
  RotateCcw,
  Sparkles,
  X,
} from "lucide-react";
import { DataI2ILogo } from "@/components/brand/DataI2ILogo";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { broadcastLocalSync } from "@/lib/hooks/useRealtimeSync";
import { cn, formatDateTime, isImageMediaUrl } from "@/lib/utils";
import { ClientReviewBundle, ClientReviewDeliverable } from "@/types/domain";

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
  const reducedMotion = useReducedMotion();
  const [bundle, setBundle] = useState<ClientReviewBundle>(initialBundle);
  const [selectedDeliverableId, setSelectedDeliverableId] = useState<string | null>(
    initialBundle.deliverables[0]?.id ?? null
  );
  const [lightboxItem, setLightboxItem] = useState<ClientReviewDeliverable | null>(null);
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submittedNotice, setSubmittedNotice] = useState<string | null>(null);
  const notesRef = useRef<HTMLTextAreaElement>(null);

  const isClientApproved =
    bundle.status === "completed" ||
    bundle.status === "client_approved" ||
    bundle.latestClientDecision?.decision === "approved";
  const isChangesRequested =
    bundle.status === "revision_required" &&
    bundle.latestClientDecision?.decision === "revision_required";

  const refreshBundle = useCallback(async () => {
    try {
      const res = await fetch(`/api/client-review/${encodeURIComponent(token)}?_=${Date.now()}`, {
        cache: "no-store",
      });
      if (!res.ok) return;
      const next = (await res.json()) as ClientReviewBundle;
      setBundle(next);
      setSelectedDeliverableId((prev) => {
        if (prev && next.deliverables.some((d) => d.id === prev)) return prev;
        return next.deliverables[0]?.id ?? null;
      });
    } catch {
      // ignore transient network errors during background sync
    }
  }, [token]);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        void refreshBundle();
      }
    };
    window.addEventListener("focus", onVisible);
    document.addEventListener("visibilitychange", onVisible);
    const interval = setInterval(() => {
      if (document.visibilityState === "visible") {
        void refreshBundle();
      }
    }, 8000);
    return () => {
      window.removeEventListener("focus", onVisible);
      document.removeEventListener("visibilitychange", onVisible);
      clearInterval(interval);
    };
  }, [refreshBundle]);

  async function submitDecision(decision: "approved" | "revision_required") {
    setErrorMsg(null);
    setSubmittedNotice(null);
    if (decision === "revision_required" && !notes.trim()) {
      setErrorMsg("Please share the specific edits you would like our team to make.");
      notesRef.current?.focus();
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

      await refreshBundle();
      broadcastLocalSync("client_review_submitted", bundle.projectId);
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

  const deliverables = bundle.deliverables;
  const activeDeliverable =
    deliverables.find((d) => d.id === selectedDeliverableId) ?? deliverables[0] ?? null;

  return (
    <div className="relative min-h-screen overflow-x-hidden bg-background text-foreground">
      {/* Subtle Studio Ambient Lighting & Dot Texture */}
      <div
        aria-hidden
        className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_at_12%_8%,rgba(89,44,229,0.11),transparent_44%),radial-gradient(ellipse_at_88%_90%,rgba(213,250,115,0.09),transparent_40%)] dark:bg-[radial-gradient(ellipse_at_12%_8%,rgba(124,77,255,0.22),transparent_46%),radial-gradient(ellipse_at_88%_90%,rgba(213,250,115,0.06),transparent_40%)]"
      />

      {/* Refined Sticky Screening Header */}
      <header className="sticky top-0 z-30 border-b border-border/70 bg-white/80 backdrop-blur-2xl dark:border-white/10 dark:bg-[#110D1B]/82">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <DataI2ILogo />
            <span className="hidden h-4 w-px bg-border/80 sm:inline-block" aria-hidden />
            <span className="hidden text-xs font-medium text-muted-foreground sm:inline">
              Client Preview &amp; Approval
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold shadow-2xs",
                isClientApproved
                  ? "border-[#95C91A]/50 bg-[#D5FA73] text-[#15121F]"
                  : isChangesRequested
                    ? "border-amber-400/50 bg-amber-500/12 text-amber-700 dark:text-amber-300"
                    : "border-[#592CE5]/30 bg-[#592CE5]/10 text-[#3E346F] dark:border-[#EADFFF]/20 dark:bg-[#592CE5]/25 dark:text-[#EADFFF]"
              )}
            >
              <span
                className={cn(
                  "h-1.5 w-1.5 rounded-full",
                  isClientApproved
                    ? "bg-emerald-600"
                    : isChangesRequested
                      ? "bg-amber-500 animate-pulse"
                      : "bg-[#592CE5] animate-pulse dark:bg-[#D5FA73]"
                )}
              />
              {isClientApproved
                ? "Approved"
                : isChangesRequested
                  ? "Changes Requested"
                  : "Awaiting Your Approval"}
            </span>
          </div>
        </div>
      </header>

      <main className="relative z-10 mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6 sm:py-10">
        {/* Luxury Client Screening Hero Card */}
        <motion.section
          initial={reducedMotion ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28 }}
          className="relative overflow-hidden rounded-[28px] border border-[#592CE5]/20 bg-white/95 p-6 shadow-[0_22px_54px_-22px_rgba(38,24,78,0.18)] ring-1 ring-inset ring-white/90 backdrop-blur-2xl sm:p-8 dark:border-[#EADFFF]/15 dark:bg-[#171324]/94 dark:ring-white/10 dark:shadow-black/65"
        >
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-12 top-0 h-px bg-gradient-to-r from-transparent via-[#592CE5]/45 to-transparent dark:via-[#EADFFF]/40"
          />

          <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-center gap-4 sm:gap-5">
              {bundle.brandLogoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={bundle.brandLogoUrl}
                  alt={bundle.businessName}
                  className="h-16 w-16 shrink-0 rounded-2xl border border-[#3E346F]/14 bg-white object-cover p-0.5 shadow-sm dark:border-white/15 dark:bg-[#1E1930]"
                />
              ) : (
                <Avatar name={bundle.businessName} size="lg" className="h-16 w-16 rounded-2xl" />
              )}

              <div className="min-w-0 space-y-1">
                <p className="inline-flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-[0.18em] text-[#592CE5] dark:text-[#D5FA73]">
                  <Sparkles className="h-3 w-3" />
                  Client Screening Room
                </p>
                <h1 className="truncate font-heading text-2xl font-extrabold tracking-tight text-foreground sm:text-3xl">
                  {bundle.businessName}
                </h1>
                {bundle.projectTitle !== bundle.businessName && (
                  <p className="truncate text-xs font-medium text-muted-foreground sm:text-sm">
                    {bundle.projectTitle}
                  </p>
                )}
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2 rounded-2xl border border-border/75 bg-muted/35 px-4 py-2.5 text-xs">
              <Layers className="h-4 w-4 text-[#592CE5] dark:text-[#D5FA73]" />
              <div>
                <p className="font-heading font-bold text-foreground">
                  {deliverables.length}{" "}
                  {deliverables.length === 1 ? "Deliverable" : "Deliverables"}
                </p>
                <p className="text-[10.5px] text-muted-foreground">Ready for inspection</p>
              </div>
            </div>
          </div>
        </motion.section>

        {/* Deliverable Switcher Strip (When Multiple Deliverables Exist) */}
        {deliverables.length > 1 && (
          <div className="flex flex-wrap items-center gap-2">
            {deliverables.map((d, idx) => {
              const selected = activeDeliverable?.id === d.id;
              const isVid = isVideoMediaUrl(d.fileUrl);
              const isImg = isImageMediaUrl(d.fileUrl);
              return (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => setSelectedDeliverableId(d.id)}
                  className={cn(
                    "inline-flex cursor-pointer items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-all",
                    selected
                      ? "border-[#592CE5] bg-[#592CE5] text-white shadow-sm shadow-[#592CE5]/30"
                      : "border-border/80 bg-surface/90 text-foreground hover:border-[#592CE5]/45 hover:bg-muted dark:bg-[#171324]"
                  )}
                >
                  <span className="font-mono text-[10.5px] opacity-80">
                    {String(idx + 1).padStart(2, "0")}
                  </span>
                  {isVid ? (
                    <Film className="h-3.5 w-3.5" />
                  ) : isImg ? (
                    <ImageIcon className="h-3.5 w-3.5" />
                  ) : (
                    <FileText className="h-3.5 w-3.5" />
                  )}
                  <span className="max-w-[180px] truncate">{d.title}</span>
                  <span
                    className={cn(
                      "rounded-full px-1.5 py-0.5 text-[10px]",
                      selected ? "bg-white/20 text-white" : "bg-muted text-muted-foreground"
                    )}
                  >
                    v{d.versionNumber}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Active Deliverable Cinema Stage */}
        {!activeDeliverable ? (
          <div className="rounded-[26px] border border-dashed border-border bg-surface/75 p-12 text-center text-xs text-muted-foreground">
            Approved deliverables will appear here shortly.
          </div>
        ) : (
          <motion.article
            key={activeDeliverable.id}
            initial={reducedMotion ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.24 }}
            className="overflow-hidden rounded-[28px] border border-border/80 bg-white/95 shadow-[0_20px_50px_-20px_rgba(24,18,46,0.18)] backdrop-blur-2xl dark:border-[#EADFFF]/14 dark:bg-[#171324]/95 dark:shadow-black/65"
          >
            {/* Deliverable Header */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 px-5 py-4 sm:px-7">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="indigo">Version {activeDeliverable.versionNumber}</Badge>
                  <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                    <Clock className="h-3 w-3" />
                    Updated {formatDateTime(activeDeliverable.updatedAt)}
                  </span>
                </div>
                <h2 className="mt-1.5 font-heading text-lg font-bold tracking-tight text-foreground sm:text-xl">
                  {activeDeliverable.title}
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {activeDeliverable.fileUrl && isImageMediaUrl(activeDeliverable.fileUrl) && (
                  <button
                    type="button"
                    onClick={() => setLightboxItem(activeDeliverable)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-border bg-surface px-3.5 py-1.5 text-xs font-semibold text-foreground transition-colors hover:border-[#592CE5]/45 hover:bg-muted"
                  >
                    <Maximize2 className="h-3.5 w-3.5 text-[#592CE5] dark:text-[#D5FA73]" />
                    <span>Inspect Fullscreen</span>
                  </button>
                )}
                {activeDeliverable.fileUrl && (
                  <a
                    href={activeDeliverable.fileUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-3.5 py-1.5 text-xs font-semibold text-foreground transition-colors hover:bg-muted"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Download</span>
                  </a>
                )}
                {activeDeliverable.externalUrl && (
                  <a
                    href={activeDeliverable.externalUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#592CE5] px-4 py-1.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#4922C4]"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>Open External Link</span>
                  </a>
                )}
              </div>
            </div>

            {/* Cinema / Museum Media Viewport */}
            <div className="bg-slate-950/[0.03] p-4 sm:p-6 dark:bg-[#0D0A16]">
              {activeDeliverable.fileUrl && isVideoMediaUrl(activeDeliverable.fileUrl) ? (
                <div className="overflow-hidden rounded-2xl border border-black/15 bg-[#090710] shadow-xl dark:border-white/10">
                  <video
                    src={activeDeliverable.fileUrl}
                    controls
                    playsInline
                    className="max-h-[65vh] w-full bg-black"
                  />
                </div>
              ) : activeDeliverable.fileUrl && isImageMediaUrl(activeDeliverable.fileUrl) ? (
                <div className="group/preview relative flex items-center justify-center overflow-hidden rounded-2xl border border-border/80 bg-[#0E0B18]/5 p-2 dark:bg-black/40">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={activeDeliverable.fileUrl}
                    alt={activeDeliverable.title}
                    onClick={() => setLightboxItem(activeDeliverable)}
                    className="max-h-[65vh] w-full cursor-zoom-in rounded-xl object-contain transition-transform duration-300 group-hover/preview:scale-[1.01]"
                  />
                </div>
              ) : activeDeliverable.fileUrl ? (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-surface p-5 text-xs">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#592CE5]/12 text-[#592CE5] dark:text-[#EADFFF]">
                      <FileText className="h-5 w-5" />
                    </div>
                    <div>
                      <p className="font-heading text-sm font-bold text-foreground">
                        Approved Deliverable File (v{activeDeliverable.versionNumber})
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        Open or download this deliverable in a new tab.
                      </p>
                    </div>
                  </div>
                  <a
                    href={activeDeliverable.fileUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#592CE5] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4922C4]"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Open File
                  </a>
                </div>
              ) : null}

              {(activeDeliverable.notes || activeDeliverable.description) && (
                <div className="mt-4 rounded-2xl border border-border/75 bg-surface/90 px-4 py-3.5 text-xs text-foreground shadow-2xs dark:bg-[#171324]/90">
                  <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
                    Studio Notes
                  </p>
                  <p className="mt-1 whitespace-pre-wrap leading-relaxed">
                    {activeDeliverable.notes || activeDeliverable.description}
                  </p>
                </div>
              )}
            </div>
          </motion.article>
        )}

        {/* Approval Action Dock */}
        <section className="rounded-[28px] border border-[#592CE5]/20 bg-white/95 p-6 shadow-[0_18px_46px_-20px_rgba(38,24,78,0.16)] backdrop-blur-2xl sm:p-7 dark:border-[#EADFFF]/15 dark:bg-[#171324]/95">
          {submittedNotice && (
            <div className="mb-4 rounded-2xl border border-[#95C91A]/50 bg-[#D5FA73]/25 px-4 py-3 text-xs font-semibold text-[#15121F] dark:text-[#D5FA73]">
              {submittedNotice}
            </div>
          )}

          {isClientApproved ? (
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#D5FA73] text-[#15121F] shadow-sm">
                  <CheckCircle2 className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="font-heading text-base font-bold text-foreground">
                    Approved &amp; Completed
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    {bundle.latestClientDecision?.createdAt
                      ? `Final approval recorded on ${formatDateTime(bundle.latestClientDecision.createdAt)}`
                      : "Final client approval recorded."}
                  </p>
                </div>
              </div>
              {bundle.latestClientDecision?.notes && (
                <p className="rounded-2xl border border-border bg-muted/35 px-4 py-2.5 text-xs italic text-foreground">
                  &ldquo;{bundle.latestClientDecision.notes}&rdquo;
                </p>
              )}
            </div>
          ) : (
            <div className="space-y-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-heading text-base font-bold text-foreground">
                    Your Approval Decision
                  </h3>
                  <p className="mt-0.5 text-muted-foreground">
                    Inspect the deliverables above, then approve for final delivery or share revision notes.
                  </p>
                </div>
              </div>

              {isChangesRequested && bundle.latestClientDecision?.notes && (
                <div className="rounded-2xl border border-amber-400/50 bg-amber-500/10 p-3.5 text-amber-800 dark:text-amber-200">
                  Latest revision feedback sent:{" "}
                  <strong className="font-semibold">
                    {bundle.latestClientDecision.notes}
                  </strong>
                </div>
              )}

              {errorMsg && (
                <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 font-medium text-rose-600 dark:text-rose-300">
                  {errorMsg}
                </div>
              )}

              <Textarea
                ref={notesRef}
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Add optional approval remarks, or describe exact edits needed..."
              />

              <div className="flex flex-wrap justify-end gap-3">
                <Button
                  type="button"
                  variant="outline"
                  disabled={submitting}
                  onClick={() => void submitDecision("revision_required")}
                  className="h-11 rounded-full border-amber-400/60 px-5 text-amber-700 hover:bg-amber-500/10 dark:text-amber-300"
                >
                  <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                  Request Changes
                </Button>
                <Button
                  type="button"
                  disabled={submitting}
                  onClick={() => void submitDecision("approved")}
                  className="h-11 rounded-full px-6"
                >
                  <CheckCircle2 className="mr-1.5 h-4 w-4" />
                  {submitting ? "Submitting..." : "Approve Deliverables"}
                </Button>
              </div>
            </div>
          )}
        </section>
      </main>

      {/* High-Resolution Image Lightbox Modal */}
      <AnimatePresence>
        {lightboxItem?.fileUrl && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setLightboxItem(null)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-xl sm:p-8"
          >
            <button
              type="button"
              onClick={() => setLightboxItem(null)}
              aria-label="Close fullscreen preview"
              className="absolute right-5 top-5 flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border border-white/20 bg-white/10 text-white hover:bg-white/20"
            >
              <X className="h-5 w-5" />
            </button>
            <motion.img
              initial={reducedMotion ? false : { scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={reducedMotion ? undefined : { scale: 0.95, opacity: 0 }}
              src={lightboxItem.fileUrl}
              alt={lightboxItem.title}
              onClick={(e) => e.stopPropagation()}
              className="max-h-[88vh] max-w-[92vw] rounded-2xl object-contain shadow-2xl"
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
