import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth/guards";
import {
  getProjectCanvasBoard,
  saveProjectCanvasBoard,
} from "@/lib/data/canvas-repo";
import { CanvasBoardNode, CanvasStroke, CanvasViewport } from "@/types/domain";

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
    return NextResponse.json(result);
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
      strokes?: CanvasStroke[];
      viewport?: CanvasViewport;
    };
    const board = await saveProjectCanvasBoard(id, auth.user, {
      nodes: Array.isArray(body.nodes) ? body.nodes : [],
      strokes: Array.isArray(body.strokes) ? body.strokes : [],
      viewport: body.viewport,
    });
    return NextResponse.json({ board });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to save canvas board";
    const status = msg.includes("Take responsibility") ? 403 : msg.includes("not found") ? 404 : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
