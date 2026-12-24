import React from "react";
import { cookies } from "next/headers";
import { DataI2ILogo } from "@/components/brand/DataI2ILogo";
import {
  verifyCanvasGuestSession,
  verifyCanvasInviteToken,
} from "@/lib/auth/crypto";
import { getAuthenticatedSession } from "@/lib/auth/session";
import { resolveCanvasCollaboratorInvite } from "@/lib/data/canvas-repo";
import { CanvasGuestInviteClient } from "@/components/projects/CanvasGuestInviteClient";

export const dynamic = "force-dynamic";

export default async function CanvasInvitePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const payload = verifyCanvasInviteToken(token);
  const resolved = payload
    ? await resolveCanvasCollaboratorInvite(
        payload.projectId,
        payload.inviteId,
        payload.email
      )
    : null;

  if (!payload || !resolved) {
    return (
      <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-background px-4 text-center text-foreground">
        <div
          aria-hidden
          className="pointer-events-none fixed inset-0 bg-[radial-gradient(circle_at_20%_15%,rgba(89,44,229,0.10),transparent_44%),radial-gradient(circle_at_85%_85%,rgba(213,250,115,0.08),transparent_40%)]"
        />
        <div className="relative z-10 flex flex-col items-center">
          <DataI2ILogo />
          <div className="mt-6 max-w-md rounded-[26px] border border-[#592CE5]/20 bg-surface/92 p-7 shadow-xl backdrop-blur-2xl dark:border-[#EADFFF]/15 dark:bg-[#171324]/92">
            <p className="text-[10.5px] font-bold uppercase tracking-[0.18em] text-[#592CE5] dark:text-[#D5FA73]">
              Studio Canvas Invite
            </p>
            <h1 className="mt-1.5 font-heading text-xl font-extrabold text-foreground">
              Invite Link Unavailable
            </h1>
            <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
              This canvas collaboration link is invalid or has been revoked by the project team.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const cookieStore = await cookies();
  const cookieKey = `datai2i_canvas_guest_${payload.inviteId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const hasGuestCookie = verifyCanvasGuestSession(cookieStore.get(cookieKey)?.value, payload);

  const session = await getAuthenticatedSession();
  const hasMatchingSession =
    Boolean(session?.user?.isActive) &&
    session?.user.email.trim().toLowerCase() === payload.email.trim().toLowerCase();

  const initiallyVerified = hasGuestCookie || hasMatchingSession;

  return (
    <CanvasGuestInviteClient
      token={token}
      projectId={payload.projectId}
      projectTitle={resolved.projectTitle}
      initiallyVerified={initiallyVerified}
      guestDisplayName={
        resolved.collaborator.name ||
        (hasMatchingSession ? session?.user.fullName : undefined)
      }
      guestEmail={initiallyVerified ? resolved.collaborator.email : undefined}
      permission={resolved.collaborator.permission}
      invitedByName={resolved.collaborator.invitedByName}
    />
  );
}
