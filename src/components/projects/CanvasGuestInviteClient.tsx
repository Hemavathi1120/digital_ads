"use client";

import React, { useState } from "react";
import { MailCheck, ShieldCheck, Sparkles } from "lucide-react";
import { DataI2ILogo } from "@/components/brand/DataI2ILogo";
import { ProjectCanvasBoard } from "@/components/projects/ProjectCanvasBoard";
import { CanvasCollaboratorPermission } from "@/types/domain";

interface CanvasGuestInviteClientProps {
  token: string;
  projectId: string;
  projectTitle: string;
  initiallyVerified: boolean;
  guestDisplayName?: string;
  guestEmail?: string;
  permission: CanvasCollaboratorPermission;
  invitedByName: string;
}

export function CanvasGuestInviteClient({
  token,
  projectId,
  projectTitle,
  initiallyVerified,
  guestDisplayName,
  guestEmail,
  permission,
  invitedByName,
}: CanvasGuestInviteClientProps) {
  const [verified, setVerified] = useState(initiallyVerified);
  const [emailInput, setEmailInput] = useState(guestEmail || "");
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [verifiedEmail, setVerifiedEmail] = useState(guestEmail || "");

  async function handleVerifyEmail(e: React.FormEvent) {
    e.preventDefault();
    if (!emailInput.trim() || verifying) return;
    setVerifying(true);
    setError(null);
    try {
      const res = await fetch(`/api/canvas-invite/${encodeURIComponent(token)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: emailInput.trim() }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        setError(json.error || "Email did not match this canvas invitation.");
        return;
      }
      setVerifiedEmail(emailInput.trim().toLowerCase());
      setVerified(true);
    } catch {
      setError("Network error while verifying email.");
    } finally {
      setVerifying(false);
    }
  }

  if (!verified) {
    return (
      <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-background px-4 py-10 text-foreground">
        <div
          aria-hidden
          className="pointer-events-none fixed inset-0 bg-[radial-gradient(circle_at_18%_18%,rgba(89,44,229,0.12),transparent_44%),radial-gradient(circle_at_85%_82%,rgba(213,250,115,0.10),transparent_42%)]"
        />
        <div className="relative z-10 flex w-full max-w-md flex-col items-center">
          <DataI2ILogo />
          <div className="mt-6 w-full rounded-[26px] border border-[#592CE5]/25 bg-surface/95 p-7 shadow-2xl shadow-[#3E346F]/15 ring-1 ring-inset ring-white/70 backdrop-blur-2xl dark:border-[#EADFFF]/20 dark:bg-[#171324]/95">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-[#EADFFF]/75 px-3 py-1 text-[10.5px] font-bold text-[#3E346F] dark:bg-[#592CE5]/30 dark:text-[#EADFFF]">
              <ShieldCheck className="h-3.5 w-3.5 text-[#592CE5] dark:text-[#D5FA73]" />
              <span>Email-Only Canvas Access</span>
            </div>

            <h1 className="mt-3 font-heading text-xl font-extrabold tracking-tight text-foreground">
              {projectTitle}
            </h1>
            <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
              <strong className="text-foreground">{invitedByName}</strong> invited your email to{" "}
              {permission === "editor" ? "view and collaborate on" : "view"} this Studio Canvas.
              Enter your invited email address below to unlock the board.
            </p>

            <form onSubmit={handleVerifyEmail} className="mt-5 space-y-3">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-foreground">
                  Invited Email Address
                </label>
                <input
                  type="email"
                  required
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-xs text-foreground outline-none focus:border-[#592CE5]"
                />
              </div>
              {error && (
                <p className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-[11px] font-medium text-rose-600 dark:text-rose-300">
                  {error}
                </p>
              )}
              <button
                type="submit"
                disabled={verifying || !emailInput.trim()}
                className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#592CE5] to-[#3E346F] px-5 py-2.5 text-xs font-bold text-white shadow-md hover:brightness-110 disabled:opacity-50"
              >
                <MailCheck className="h-4 w-4 text-[#D5FA73]" />
                <span>{verifying ? "Verifying Email..." : "Open Studio Canvas"}</span>
              </button>
            </form>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background px-3 py-5 sm:px-6">
      <div className="mx-auto max-w-[1440px] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#592CE5]/20 bg-surface/90 px-4 py-3 shadow-sm backdrop-blur-xl dark:border-[#EADFFF]/15 dark:bg-[#151122]/90">
          <div className="flex items-center gap-3">
            <DataI2ILogo />
            <div className="h-5 w-px bg-border" />
            <div>
              <p className="font-heading text-sm font-bold text-foreground">{projectTitle}</p>
              <p className="text-[11px] text-muted-foreground">
                Collaborating as{" "}
                <strong className="text-foreground">
                  {guestDisplayName || verifiedEmail}
                </strong>{" "}
                · {permission === "editor" ? "Can View & Edit" : "View Only"}
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#592CE5]/25 bg-[#EADFFF]/50 px-3 py-1 text-[11px] font-bold text-[#3E346F] dark:bg-[#592CE5]/30 dark:text-[#EADFFF]">
            <Sparkles className="h-3.5 w-3.5 text-[#592CE5] dark:text-[#D5FA73]" />
            Live Synced Canvas
          </span>
        </div>

        <ProjectCanvasBoard
          projectId={projectId}
          projectTitle={projectTitle}
          canEdit={permission === "editor"}
          currentUserName={guestDisplayName || verifiedEmail}
          brandAssets={[]}
          referenceFiles={[]}
          productionAssets={[]}
          guestInviteToken={token}
        />
      </div>
    </div>
  );
}
