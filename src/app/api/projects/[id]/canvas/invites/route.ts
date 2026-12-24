import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth/guards";
import {
  addOrUpdateCanvasCollaborator,
  getProjectCanvasBoard,
  removeCanvasCollaborator,
} from "@/lib/data/canvas-repo";
import { emitLiveChange } from "@/lib/realtime/live-bus";
import { CanvasCollaboratorPermission } from "@/types/domain";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiUser(["art_director", "team_member"]);
  if (!auth.ok) return auth.response;
  const { id } = await context.params;

  const result = await getProjectCanvasBoard(id, auth.user);
  if (!result) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }
  return NextResponse.json({
    collaborators: result.board.collaborators ?? [],
    canManage: result.canEdit,
  });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiUser(["art_director", "team_member"]);
  if (!auth.ok) return auth.response;
  const { id } = await context.params;

  try {
    const body = (await request.json()) as {
      email?: string;
      name?: string;
      permission?: CanvasCollaboratorPermission;
    };
    const email = String(body.email || "").trim().toLowerCase();
    if (!email) {
      return NextResponse.json({ error: "Email address is required" }, { status: 400 });
    }

    const res = await addOrUpdateCanvasCollaborator(id, auth.user, {
      email,
      name: typeof body.name === "string" ? body.name : undefined,
      permission: body.permission === "viewer" ? "viewer" : "editor",
    });

    emitLiveChange("canvas_updated", id);
    return NextResponse.json({
      collaborator: res.collaborator,
      collaborators: res.collaborators,
      invitePath: `/canvas-invite/${res.collaborator.token}`,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to invite collaborator";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiUser(["art_director", "team_member"]);
  if (!auth.ok) return auth.response;
  const { id } = await context.params;

  try {
    const body = (await request.json()) as {
      email?: string;
      permission?: CanvasCollaboratorPermission;
    };
    const email = String(body.email || "").trim().toLowerCase();
    if (!email) {
      return NextResponse.json({ error: "Email address is required" }, { status: 400 });
    }
    const res = await addOrUpdateCanvasCollaborator(id, auth.user, {
      email,
      permission: body.permission === "viewer" ? "viewer" : "editor",
    });
    emitLiveChange("canvas_updated", id);
    return NextResponse.json({
      collaborator: res.collaborator,
      collaborators: res.collaborators,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to update permission";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiUser(["art_director", "team_member"]);
  if (!auth.ok) return auth.response;
  const { id } = await context.params;

  try {
    const body = (await request.json()) as { collaboratorId?: string; email?: string };
    const targetKey = String(body.collaboratorId || body.email || "").trim();
    if (!targetKey) {
      return NextResponse.json({ error: "Collaborator ID or email required" }, { status: 400 });
    }
    const collaborators = await removeCanvasCollaborator(id, auth.user, targetKey);
    emitLiveChange("canvas_updated", id);
    return NextResponse.json({ collaborators });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to remove collaborator";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
