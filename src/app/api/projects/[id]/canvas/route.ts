import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth/guards";
import {
  getProjectCanvasBoard,
  saveProjectCanvasBoard,
} from "@/lib/data/canvas-repo";
import { emitLiveChange } from "@/lib/realtime/live-bus";
import {
  CanvasBoardNode,
  CanvasCollaborator,
  CanvasEdge,
  CanvasOperationLog,
  CanvasStroke,
  CanvasVersionSnapshot,
  CanvasViewport,
  PersistedAgentMessage,
  SavedConceptItem,
} from "@/types/domain";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiUser(["art_director", "team_member"]);
  if (!auth.ok) return auth.response;
  const { id } = await context.params;

  try {
    const result = await getProjectCanvasBoard(id, auth.user);
    if (!result) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 });
    }
    return NextResponse.json(result, {
      headers: {
        "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load canvas board" },
      { status: 400 }
    );
  }
}

export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiUser(["art_director", "team_member"]);
  if (!auth.ok) return auth.response;
  const { id } = await context.params;

  try {
    const body = (await request.json()) as {
      nodes?: CanvasBoardNode[];
      edges?: CanvasEdge[];
      strokes?: CanvasStroke[];
      viewport?: CanvasViewport;
      versions?: CanvasVersionSnapshot[];
      operationLogs?: CanvasOperationLog[];
      aiConversation?: PersistedAgentMessage[];
      savedConcepts?: SavedConceptItem[];
      collaborators?: CanvasCollaborator[];
      activeVersionLabel?: string;
    };
    const board = await saveProjectCanvasBoard(id, auth.user, {
      nodes: Array.isArray(body.nodes) ? body.nodes : [],
      edges: Array.isArray(body.edges) ? body.edges : undefined,
      strokes: Array.isArray(body.strokes) ? body.strokes : [],
      viewport: body.viewport,
      versions: Array.isArray(body.versions) ? body.versions : undefined,
      operationLogs: Array.isArray(body.operationLogs) ? body.operationLogs : undefined,
      aiConversation: Array.isArray(body.aiConversation) ? body.aiConversation : undefined,
      savedConcepts: Array.isArray(body.savedConcepts) ? body.savedConcepts : undefined,
      collaborators: Array.isArray(body.collaborators) ? body.collaborators : undefined,
      activeVersionLabel:
        typeof body.activeVersionLabel === "string" ? body.activeVersionLabel : undefined,
    });
    emitLiveChange("canvas_updated", id);
    return NextResponse.json({ board });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to save canvas board";
    const status = msg.includes("Take responsibility") ? 403 : msg.includes("not found") ? 404 : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
