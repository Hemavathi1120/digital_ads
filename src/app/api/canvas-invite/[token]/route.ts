import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  signCanvasGuestSession,
  verifyCanvasGuestSession,
  verifyCanvasInviteToken,
} from "@/lib/auth/crypto";
import { getAuthenticatedSession } from "@/lib/auth/session";
import {
  resolveCanvasCollaboratorInvite,
  saveCanvasForInvitedEmail,
} from "@/lib/data/canvas-repo";
import { emitLiveChange } from "@/lib/realtime/live-bus";
import {
  CanvasBoardNode,
  CanvasEdge,
  CanvasStroke,
  CanvasVersionSnapshot,
  CanvasViewport,
  SavedConceptItem,
} from "@/types/domain";

export const dynamic = "force-dynamic";

function guestCookieName(inviteId: string): string {
  return `datai2i_canvas_guest_${inviteId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
}

async function isInviteSessionAuthorized(
  payload: { projectId: string; inviteId: string; email: string }
): Promise<boolean> {
  const cookieStore = await cookies();
  const cookieVal = cookieStore.get(guestCookieName(payload.inviteId))?.value;
  if (verifyCanvasGuestSession(cookieVal, payload)) {
    return true;
  }
  const session = await getAuthenticatedSession();
  if (
    session?.user?.isActive &&
    session.user.email.trim().toLowerCase() === payload.email.trim().toLowerCase()
  ) {
    return true;
  }
  return false;
}

export async function POST(
  request: Request,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  const payload = verifyCanvasInviteToken(token);
  if (!payload) {
    return NextResponse.json({ error: "Invalid or expired invite link" }, { status: 404 });
  }

  const resolved = await resolveCanvasCollaboratorInvite(
    payload.projectId,
    payload.inviteId,
    payload.email
  );
  if (!resolved) {
    return NextResponse.json(
      { error: "This canvas invitation was revoked or is no longer active." },
      { status: 404 }
    );
  }

  let body: { email?: string };
  try {
    body = (await request.json()) as { email?: string };
  } catch {
    return NextResponse.json({ error: "Email address is required" }, { status: 400 });
  }

  const submittedEmail = String(body.email || "").trim().toLowerCase();
  if (!submittedEmail || submittedEmail !== payload.email.toLowerCase()) {
    return NextResponse.json(
      { error: "That email does not match the invited collaborator for this canvas link." },
      { status: 403 }
    );
  }

  const signedCookie = signCanvasGuestSession(payload);
  const res = NextResponse.json({ ok: true });
  res.cookies.set(guestCookieName(payload.inviteId), signedCookie, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 14,
  });
  return res;
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  const payload = verifyCanvasInviteToken(token);
  if (!payload) {
    return NextResponse.json({ error: "Invalid invite link" }, { status: 404 });
  }

  const resolved = await resolveCanvasCollaboratorInvite(
    payload.projectId,
    payload.inviteId,
    payload.email
  );
  if (!resolved) {
    return NextResponse.json(
      { error: "This canvas invite has been revoked." },
      { status: 404 }
    );
  }

  const authorized = await isInviteSessionAuthorized(payload);
  if (!authorized) {
    return NextResponse.json(
      { error: "Email verification required", requiresEmailVerification: true },
      { status: 403 }
    );
  }

  // Expose strictly canvas state (strip internal collaborator emails list)
  return NextResponse.json(
    {
      projectTitle: resolved.projectTitle,
      canEdit: resolved.collaborator.permission === "editor",
      guestEmail: resolved.collaborator.email,
      guestName: resolved.collaborator.name || resolved.collaborator.email,
      board: {
        ...resolved.board,
        collaborators: undefined,
        aiConversation: undefined,
        operationLogs: undefined,
      },
    },
    {
      headers: {
        "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
      },
    }
  );
}

export async function PUT(
  request: Request,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  const payload = verifyCanvasInviteToken(token);
  if (!payload) {
    return NextResponse.json({ error: "Invalid invite link" }, { status: 404 });
  }

  const authorized = await isInviteSessionAuthorized(payload);
  if (!authorized) {
    return NextResponse.json({ error: "Email verification required" }, { status: 403 });
  }

  try {
    const body = (await request.json()) as {
      nodes?: CanvasBoardNode[];
      edges?: CanvasEdge[];
      strokes?: CanvasStroke[];
      viewport?: CanvasViewport;
      versions?: CanvasVersionSnapshot[];
      savedConcepts?: SavedConceptItem[];
      activeVersionLabel?: string;
    };

    const board = await saveCanvasForInvitedEmail(
      payload.projectId,
      payload.inviteId,
      payload.email,
      {
        nodes: Array.isArray(body.nodes) ? body.nodes : [],
        edges: Array.isArray(body.edges) ? body.edges : undefined,
        strokes: Array.isArray(body.strokes) ? body.strokes : [],
        viewport: body.viewport,
        versions: Array.isArray(body.versions) ? body.versions : undefined,
        savedConcepts: Array.isArray(body.savedConcepts) ? body.savedConcepts : undefined,
        activeVersionLabel:
          typeof body.activeVersionLabel === "string" ? body.activeVersionLabel : undefined,
      }
    );

    emitLiveChange("canvas_updated", payload.projectId);
    return NextResponse.json({
      board: {
        ...board,
        collaborators: undefined,
        aiConversation: undefined,
        operationLogs: undefined,
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to save canvas";
    const status = msg.includes("view access") ? 403 : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
